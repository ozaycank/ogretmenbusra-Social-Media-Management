import { useCallback, useEffect, useState } from 'react';
import { Menu, RefreshCw } from 'lucide-react';
import { ComposeQueuePage } from './components/ComposeQueuePage';
import { ContentDetailDrawer } from './components/ContentDetailDrawer';
import { ContentListPage } from './components/ContentListPage';
import { HistoryPage } from './components/HistoryPage';
import { OverviewPage } from './components/OverviewPage';
import { SettingsPage } from './components/SettingsPage';
import { Sidebar, type NavSection } from './components/Sidebar';
import {
  fetchServerConfigStatus,
  fetchSyncedFeedFromServer,
  runTelegramConnectionTest,
} from './lib/apiClient';
import { DEMO_SAMPLE_FEED_ITEMS } from './lib/demoData';
import {
  appendPublishHistory,
  appendSyncLog,
  clearAllLocalData,
  DEFAULT_SYNC_SETTINGS,
  deleteItemsBySource,
  deletePublishHistoryBySource,
  loadAllItems,
  loadMetaState,
  loadPublishHistory,
  loadSyncLogs,
  saveItemsBatch,
  saveMetaValue,
  saveSingleItem,
} from './lib/storage';
import { mergeSyncedFeedItems, resolveNextSyncTimestamp } from './lib/syncEngine';
import type {
  ApiErrorPayload,
  LocalFileFallback,
  PlatformPublishStatus,
  PublishHistoryEntry,
  ServerConfigStatus,
  StoredContentItem,
  SyncLogEntry,
  SyncSettings,
  TelegramConnectionTestResult,
  TelegramSendResponse,
  WorkflowStatus,
} from './types/content';

const SECTION_TITLES: Record<NavSection, string> = {
  overview: 'Genel Bakış',
  materials: 'Materyaller',
  news: 'Eğitim Haberleri',
  compose: 'Paylaşım Hazırlama',
  history: 'Paylaşım Geçmişi',
  settings: 'Ayarlar',
};

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [isHydrating, setIsHydrating] = useState(true);
  const [items, setItems] = useState<StoredContentItem[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);
  const [publishHistory, setPublishHistory] = useState<PublishHistoryEntry[]>([]);
  const [lastSuccessfulSyncAt, setLastSuccessfulSyncAt] = useState<string | null>(null);
  const [initialSyncCompleted, setInitialSyncCompleted] = useState(false);
  const [settings, setSettings] = useState<SyncSettings>(DEFAULT_SYNC_SETTINGS);
  const [configStatus, setConfigStatus] = useState<ServerConfigStatus | null>(null);
  const [telegramTestResult, setTelegramTestResult] =
    useState<TelegramConnectionTestResult | null>(null);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [activeStudioItemId, setActiveStudioItemId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncError, setLastSyncError] = useState<ApiErrorPayload | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const handleOpenInStudio = useCallback((item: StoredContentItem) => {
    setActiveStudioItemId(item.id);
    setActiveSection('compose');
  }, []);

  const refreshConfigStatus = useCallback(async () => {
    try {
      const cfg = await fetchServerConfigStatus();
      setConfigStatus(cfg);
    } catch {
      // Keep previous configStatus if server briefly unreachable
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      try {
        const [storedItems, storedLogs, storedHistory, metaState] = await Promise.all([
          loadAllItems(),
          loadSyncLogs(),
          loadPublishHistory(),
          loadMetaState(),
        ]);
        if (!active) return;
        setItems(storedItems);
        setSyncLogs(storedLogs);
        setPublishHistory(storedHistory);
        setLastSuccessfulSyncAt(metaState.lastSuccessfulSyncAt);
        setInitialSyncCompleted(metaState.initialSyncCompleted);
        setSettings(metaState.settings);
      } finally {
        if (active) setIsHydrating(false);
      }
    }

    void hydrate();
    void refreshConfigStatus();

    return () => {
      active = false;
    };
  }, [refreshConfigStatus]);

  const showTransientNotice = useCallback((msg: string) => {
    setStatusFeedback(msg);
    window.setTimeout(() => {
      setStatusFeedback((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const handleSyncNow = useCallback(async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setLastSyncError(null);

    const startedAt = new Date().toISOString();
    const isInitial = !initialSyncCompleted;
    const mode: SyncLogEntry['mode'] = isInitial ? 'initial' : 'incremental';

    try {
      const result = await fetchSyncedFeedFromServer({
        type: settings.defaultFeedType,
        limit: settings.pageLimit,
        since: isInitial ? null : lastSuccessfulSyncAt,
        fetchAll: true,
      });

      const finishedAt = new Date().toISOString();

      if (!result.ok) {
        // CRITICAL: Never advance lastSuccessfulSyncAt on failure
        const errorLog: SyncLogEntry = {
          id: `sync_${Date.now()}`,
          startedAt,
          finishedAt,
          mode,
          status: 'error',
          pagesFetched: 0,
          totalReceived: 0,
          addedCount: 0,
          updatedCount: 0,
          archivedCount: 0,
          skippedCount: 0,
          httpStatus: result.httpStatus,
          errorCode: result.code,
          errorMessage: result.message,
        };
        await appendSyncLog(errorLog);
        setSyncLogs((prev) => [errorLog, ...prev]);
        setLastSyncError(result);
        return;
      }

      const mergeResult = mergeSyncedFeedItems({
        existingItems: items,
        incomingItems: result.items,
        isInitialSync: isInitial,
        archiveInitialSync: settings.archiveInitialSync,
        syncTimestamp: finishedAt,
        dataSource: 'live',
      });

      const nextSyncAt = resolveNextSyncTimestamp({
        syncSucceeded: true,
        previousSyncAt: lastSuccessfulSyncAt,
        responseGeneratedAt: result.meta.generatedAt,
        fallbackNow: finishedAt,
      });

      await saveItemsBatch(mergeResult.mergedItems);
      await saveMetaValue('lastSuccessfulSyncAt', nextSyncAt);
      if (isInitial) {
        await saveMetaValue('initialSyncCompleted', true);
      }

      const successLog: SyncLogEntry = {
        id: `sync_${Date.now()}`,
        startedAt,
        finishedAt,
        mode,
        status: 'success',
        pagesFetched: result.pagesFetched,
        totalReceived: result.items.length,
        addedCount: mergeResult.addedCount,
        updatedCount: mergeResult.updatedCount,
        archivedCount: mergeResult.archivedCount,
        skippedCount: mergeResult.skippedCount,
      };

      await appendSyncLog(successLog);

      setItems(mergeResult.mergedItems);
      setLastSuccessfulSyncAt(nextSyncAt);
      if (isInitial) setInitialSyncCompleted(true);
      setSyncLogs((prev) => [successLog, ...prev]);
      showTransientNotice(
        `Senkronizasyon tamamlandı: ${mergeResult.addedCount} yeni, ${mergeResult.updatedCount} güncellenen, ${mergeResult.archivedCount} arşiv.`,
      );
    } catch {
      const finishedAt = new Date().toISOString();
      const networkError: ApiErrorPayload = {
        ok: false,
        code: 'NETWORK_ERROR',
        httpStatus: 502,
        message: 'Yerel sunucu ile iletişim kurulamadı. Sunucunun çalıştığından emin olun.',
      };
      const errorLog: SyncLogEntry = {
        id: `sync_${Date.now()}`,
        startedAt,
        finishedAt,
        mode,
        status: 'error',
        pagesFetched: 0,
        totalReceived: 0,
        addedCount: 0,
        updatedCount: 0,
        archivedCount: 0,
        skippedCount: 0,
        httpStatus: 502,
        errorCode: 'NETWORK_ERROR',
        errorMessage: networkError.message,
      };
      await appendSyncLog(errorLog);
      setSyncLogs((prev) => [errorLog, ...prev]);
      setLastSyncError(networkError);
    } finally {
      setIsSyncing(false);
    }
  }, [
    initialSyncCompleted,
    isSyncing,
    items,
    lastSuccessfulSyncAt,
    settings,
    showTransientNotice,
  ]);

  const handleLoadDemoData = useCallback(async () => {
    const now = new Date().toISOString();
    // Simulate realistic mix: first 4 historical items archived, newest 2 items in draft
    const historical = DEMO_SAMPLE_FEED_ITEMS.slice(2);
    const newest = DEMO_SAMPLE_FEED_ITEMS.slice(0, 2);

    const pass1 = mergeSyncedFeedItems({
      existingItems: items,
      incomingItems: historical,
      isInitialSync: true,
      archiveInitialSync: true,
      syncTimestamp: now,
      dataSource: 'demo',
    });

    const pass2 = mergeSyncedFeedItems({
      existingItems: pass1.mergedItems,
      incomingItems: newest,
      isInitialSync: false,
      archiveInitialSync: true,
      syncTimestamp: now,
      dataSource: 'demo',
    });

    await saveItemsBatch(pass2.mergedItems);

    const logEntry: SyncLogEntry = {
      id: `demo_${Date.now()}`,
      startedAt: now,
      finishedAt: now,
      mode: 'demo_seed',
      status: 'success',
      pagesFetched: 1,
      totalReceived: DEMO_SAMPLE_FEED_ITEMS.length,
      addedCount: pass2.addedCount,
      updatedCount: pass1.updatedCount + pass2.updatedCount,
      archivedCount: pass1.archivedCount,
      skippedCount: pass1.skippedCount + pass2.skippedCount,
    };
    await appendSyncLog(logEntry);

    setItems(pass2.mergedItems);
    setSyncLogs((prev) => [logEntry, ...prev]);
    setLastSyncError(null);
    showTransientNotice(
      'Örnek geliştirme verisi yüklendi (Gerçek API verisi değildir).',
    );
  }, [items, showTransientNotice]);

  const handleClearDemoData = useCallback(async () => {
    await deleteItemsBySource('demo');
    await deletePublishHistoryBySource('demo');
    const [remainingItems, remainingHistory] = await Promise.all([
      loadAllItems(),
      loadPublishHistory(),
    ]);
    setItems(remainingItems);
    setPublishHistory(remainingHistory);
    setSelectedItemId((prev) =>
      remainingItems.some((i) => i.id === prev) ? prev : null,
    );
    showTransientNotice('Örnek geliştirme verisi temizlendi.');
  }, [showTransientNotice]);

  const handleClearAllData = useCallback(async () => {
    await clearAllLocalData();
    setItems([]);
    setSyncLogs([]);
    setPublishHistory([]);
    setLastSuccessfulSyncAt(null);
    setInitialSyncCompleted(false);
    setSettings(DEFAULT_SYNC_SETTINGS);
    setSelectedItemId(null);
    setLastSyncError(null);
    showTransientNotice('Tüm yerel IndexedDB kayıtları sıfırlandı.');
  }, [showTransientNotice]);

  const handleChangeWorkflowStatus = useCallback(
    async (item: StoredContentItem, nextStatus: WorkflowStatus) => {
      const updated: StoredContentItem = {
        ...item,
        workflowStatus: nextStatus,
        hasUnpublishedUpdate:
          nextStatus === 'archived' ? false : item.hasUnpublishedUpdate,
      };
      await saveSingleItem(updated);
      setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
    },
    [],
  );

  const handleAttachLocalFallback = useCallback(
    async (item: StoredContentItem, fileInfo: LocalFileFallback) => {
      const updated: StoredContentItem = {
        ...item,
        localFallbackFile: fileInfo,
      };
      await saveSingleItem(updated);
      setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
    },
    [],
  );

  const handleUpdateSettings = useCallback(async (next: SyncSettings) => {
    setSettings(next);
    await saveMetaValue('settings', next);
  }, []);

  const handleTestTelegram = useCallback(async (): Promise<TelegramConnectionTestResult> => {
    try {
      const result = await runTelegramConnectionTest();
      setTelegramTestResult(result);
      return result;
    } catch {
      const fallback: TelegramConnectionTestResult = {
        ok: false,
        httpStatus: 502,
        code: 'NETWORK_ERROR',
        message: 'Yerel sunucu Telegram test uç noktasına erişilemedi.',
        checkedAt: new Date().toISOString(),
        botConfigured: Boolean(configStatus?.telegramBotConfigured),
        channelConfigured: Boolean(configStatus?.telegramChannelConfigured),
        steps: {
          getMe: 'skipped',
          getChat: 'skipped',
          getChatMember: 'skipped',
          canPostMessages: 'skipped',
        },
      };
      setTelegramTestResult(fallback);
      return fallback;
    }
  }, [configStatus]);

  const handleRecordTelegramOutcome = useCallback(
    async ({
      item,
      response,
      channelLabel,
    }: {
      item: StoredContentItem;
      response: TelegramSendResponse;
      channelLabel: string;
    }) => {
      const platformStatus: PlatformPublishStatus =
        response.ok && response.outcome === 'sent'
          ? 'telegram_sent'
          : response.outcome === 'unverified'
            ? 'unverified'
            : response.outcome === 'duplicate' && response.messageId
              ? 'telegram_sent'
              : 'error';

      const historyEntry: PublishHistoryEntry = {
        id: `pub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        contentId: item.id,
        contentTitle: item.title,
        contentType: item.type,
        platform: 'telegram',
        status: platformStatus,
        timestamp: response.sentAt || new Date().toISOString(),
        messageId: response.messageId ?? null,
        channelInfo: response.channelTitle || channelLabel || null,
        transactionId: response.transactionId,
        errorMessage: response.ok ? null : response.message,
        note: response.ok ? response.message : undefined,
        dataSource: item.dataSource,
      };

      await appendPublishHistory(historyEntry);
      setPublishHistory((prev) => [historyEntry, ...prev]);

      // Update item's Telegram platform record in IndexedDB
      const updatedItem: StoredContentItem = {
        ...item,
        workflowStatus:
          platformStatus === 'telegram_sent' && item.workflowStatus !== 'archived'
            ? 'published'
            : item.workflowStatus,
        hasUnpublishedUpdate:
          platformStatus === 'telegram_sent' ? false : item.hasUnpublishedUpdate,
        platforms: {
          ...item.platforms,
          telegram: {
            status: platformStatus,
            updatedAt: historyEntry.timestamp,
            messageId: response.messageId ?? item.platforms.telegram.messageId ?? null,
            channelTitle: response.channelTitle || channelLabel || item.platforms.telegram.channelTitle || null,
            transactionId: response.transactionId,
            errorMessage: response.ok ? null : response.message,
          },
        },
      };

      await saveSingleItem(updatedItem);
      setItems((prev) => prev.map((entry) => (entry.id === updatedItem.id ? updatedItem : entry)));

      if (response.ok) {
        showTransientNotice(
          `Telegram’a gönderildi: "${item.title}" (message_id: ${response.messageId})`,
        );
      } else if (response.outcome === 'unverified') {
        showTransientNotice(
          'Sonuç doğrulanamadı: Lütfen Telegram kanalınızı kontrol edin.',
        );
      }
    },
    [showTransientNotice],
  );

  const selectedItem = items.find((item) => item.id === selectedItemId) || null;
  const demoItemsCount = items.filter((item) => item.dataSource === 'demo').length;
  const materialCount = items.filter((item) => item.type === 'material').length;
  const newsCount = items.filter((item) => item.type === 'news').length;
  const draftQueueCount = items.filter(
    (item) =>
      item.workflowStatus === 'draft' ||
      item.workflowStatus === 'ready' ||
      item.workflowStatus === 'waiting_manual' ||
      item.hasUnpublishedUpdate,
  ).length;

  return (
    <div className="min-h-screen flex bg-[#F6F8F9] text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        counts={{
          materials: materialCount,
          news: newsCount,
          draftQueue: draftQueueCount,
        }}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Contextual Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Menüyü aç"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                ÖğretmenBüşra
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 text-base whitespace-nowrap truncate">
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void handleSyncNow()}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isSyncing ? 'Senkronize Ediliyor...' : 'Şimdi Senkronize Et'}</span>
            </button>
          </div>
        </header>

        {/* Explicit Demo Data Disclosure Bar (never pretends to be live API) */}
        {demoItemsCount > 0 && (
          <div
            data-testid="demo-data-banner"
            className="bg-slate-900 text-slate-100 px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <span>
              <strong>Örnek geliştirme verisi aktif ({demoItemsCount} kayıt)</strong> — Arayüz testi içindir, gerçek ogretmenbusra.com API verisi değildir.
            </span>
            <button
              type="button"
              onClick={() => void handleClearDemoData()}
              className="text-teal-300 hover:text-teal-200 font-medium underline underline-offset-2 whitespace-nowrap"
            >
              Örnek Veriyi Temizle
            </button>
          </div>
        )}

        {/* Transient Action Feedback */}
        {statusFeedback && (
          <div
            role="status"
            className="bg-teal-50 border-b border-teal-200 px-4 sm:px-6 lg:px-8 py-2.5 text-xs font-medium text-teal-900"
          >
            {statusFeedback}
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {isHydrating ? (
            <div className="space-y-4">
              <div className="h-28 rounded-xl bg-white border border-slate-200 animate-pulse" />
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
                <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {activeSection === 'overview' && (
                <OverviewPage
                  items={items}
                  publishHistory={publishHistory}
                  configStatus={configStatus}
                  lastSuccessfulSyncAt={lastSuccessfulSyncAt}
                  isSyncing={isSyncing}
                  lastSyncError={lastSyncError}
                  onSyncNow={() => void handleSyncNow()}
                  onNavigate={setActiveSection}
                  onSelectItem={(item) => setSelectedItemId(item.id)}
                  onLoadDemoData={() => void handleLoadDemoData()}
                />
              )}

              {activeSection === 'materials' && (
                <ContentListPage
                  contentType="material"
                  items={items}
                  onSelectItem={(item) => setSelectedItemId(item.id)}
                  onOpenInStudio={handleOpenInStudio}
                  onPromoteToDraft={(item) => void handleChangeWorkflowStatus(item, 'draft')}
                  onSyncNow={() => void handleSyncNow()}
                  isSyncing={isSyncing}
                />
              )}

              {activeSection === 'news' && (
                <ContentListPage
                  contentType="news"
                  items={items}
                  onSelectItem={(item) => setSelectedItemId(item.id)}
                  onOpenInStudio={handleOpenInStudio}
                  onPromoteToDraft={(item) => void handleChangeWorkflowStatus(item, 'draft')}
                  onSyncNow={() => void handleSyncNow()}
                  isSyncing={isSyncing}
                />
              )}

              {activeSection === 'compose' && (
                <ComposeQueuePage
                  items={items}
                  activeStudioItemId={activeStudioItemId}
                  configStatus={configStatus}
                  telegramTestResult={telegramTestResult}
                  publishHistory={publishHistory}
                  onTestTelegram={handleTestTelegram}
                  onRecordTelegramOutcome={handleRecordTelegramOutcome}
                  onSelectStudioItem={setActiveStudioItemId}
                  onSelectItemDetail={(item) => setSelectedItemId(item.id)}
                  onChangeWorkflowStatus={(item, st) =>
                    void handleChangeWorkflowStatus(item, st)
                  }
                  onNavigate={setActiveSection}
                />
              )}

              {activeSection === 'history' && (
                <HistoryPage syncLogs={syncLogs} publishHistory={publishHistory} />
              )}

              {activeSection === 'settings' && (
                <SettingsPage
                  configStatus={configStatus}
                  telegramTestResult={telegramTestResult}
                  settings={settings}
                  totalItemsCount={items.length}
                  demoItemsCount={demoItemsCount}
                  lastSuccessfulSyncAt={lastSuccessfulSyncAt}
                  onUpdateSettings={(next) => void handleUpdateSettings(next)}
                  onRefreshConfigStatus={refreshConfigStatus}
                  onTestTelegram={handleTestTelegram}
                  onLoadDemoData={handleLoadDemoData}
                  onClearDemoData={handleClearDemoData}
                  onClearAllData={handleClearAllData}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ContentDetailDrawer
        item={selectedItem}
        onClose={() => setSelectedItemId(null)}
        onChangeWorkflowStatus={(item, st) => void handleChangeWorkflowStatus(item, st)}
        onAttachLocalFallback={(item, fileInfo) =>
          void handleAttachLocalFallback(item, fileInfo)
        }
        onOpenInStudio={handleOpenInStudio}
      />
    </div>
  );
}
