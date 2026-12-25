import {
  AlertCircle,
  ArrowRight,
  Database,
  ExternalLink,
  RefreshCw,
  Settings,
} from 'lucide-react';
import {
  formatMimeShortLabel,
  formatTurkishDate,
  formatTurkishDateTime,
  getSafeExternalHref,
  getWorkflowStatusLabel,
} from '../lib/formatters';
import type {
  ApiErrorPayload,
  PublishHistoryEntry,
  ServerConfigStatus,
  StoredContentItem,
} from '../types/content';
import type { NavSection } from './Sidebar';

interface OverviewPageProps {
  items: StoredContentItem[];
  publishHistory: PublishHistoryEntry[];
  configStatus: ServerConfigStatus | null;
  lastSuccessfulSyncAt: string | null;
  isSyncing: boolean;
  lastSyncError: ApiErrorPayload | null;
  onSyncNow: () => void;
  onNavigate: (section: NavSection) => void;
  onSelectItem: (item: StoredContentItem) => void;
  onLoadDemoData: () => void;
}

export function OverviewPage({
  items,
  publishHistory,
  configStatus,
  lastSuccessfulSyncAt,
  isSyncing,
  lastSyncError,
  onSyncNow,
  onNavigate,
  onSelectItem,
  onLoadDemoData,
}: OverviewPageProps) {
  const materials = items.filter((item) => item.type === 'material');
  const news = items.filter((item) => item.type === 'news');
  const newDraftItems = items.filter(
    (item) => item.workflowStatus === 'draft' || item.hasUnpublishedUpdate,
  );
  const pendingPrepareItems = items.filter(
    (item) =>
      item.workflowStatus === 'draft' ||
      item.workflowStatus === 'ready' ||
      item.workflowStatus === 'waiting_manual',
  );
  const telegramSentCount = publishHistory.filter(
    (entry) => entry.platform === 'telegram' && entry.status === 'telegram_sent',
  ).length;

  const recentMaterials = materials.slice(0, 5);
  const recentNews = news.slice(0, 5);

  const telegramReady = Boolean(
    configStatus?.telegramBotConfigured && configStatus?.telegramChannelConfigured,
  );
  const apiReady = Boolean(configStatus?.feedSecretConfigured);

  return (
    <div className="space-y-8">
      {/* Honest API status banner when secret is not configured yet */}
      {configStatus && !apiReady && (
        <section
          aria-label="API bağlantı durumu"
          className="bg-white border border-amber-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-amber-800 font-medium text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Gerçek API bağlantısı henüz yapılandırılmadı</span>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Yerel sunucu ortamında <code className="font-mono-tabular text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">SOCIAL_FEED_SECRET</code> anahtarı bulunamadı. Gerçek materyal ve haberleri çekmek için <code className="font-mono-tabular text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">.env.local</code> dosyasını yapılandırın veya arayüzü test etmek için açıkça işaretli örnek veriyi yükleyin.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
              <span>Ayarları İncele</span>
            </button>
            {items.length === 0 && (
              <button
                type="button"
                onClick={onLoadDemoData}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Database className="w-4 h-4" aria-hidden="true" />
                <span>Örnek Veri Yükle (Test)</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Last sync error alert */}
      {lastSyncError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="text-sm font-semibold text-red-900">
              Senkronizasyon hatası (HTTP {lastSyncError.httpStatus})
            </p>
            <p className="text-sm text-red-800">{lastSyncError.message}</p>
            <p className="text-xs text-red-700">
              Son başarılı senkronizasyon zamanı korunmuştur; hiçbir içerik atlanmadı.
            </p>
          </div>
          <button
            type="button"
            onClick={onSyncNow}
            disabled={isSyncing}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-white border border-red-300 text-red-900 hover:bg-red-100 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Tekrar Dene</span>
          </button>
        </div>
      )}

      {/* Primary KPI metric strip — single elevation, hairline dividers, tabular numbers */}
      <section aria-label="Özet metrikler">
        <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-6 space-y-2">
            <p className="text-xs font-medium text-slate-500">Yeni İçerik Sayısı</p>
            <p
              data-testid="metric-new-items"
              className="text-3xl font-display font-semibold text-slate-900 font-mono-tabular"
            >
              {newDraftItems.length}
            </p>
            <p className="text-xs text-slate-500">
              Toplam {items.length} kayıt · {materials.length} materyal · {news.length} haber
            </p>
          </div>

          <div className="p-6 space-y-2">
            <p className="text-xs font-medium text-slate-500">Hazırlanmayı Bekleyenler</p>
            <p
              data-testid="metric-pending-posts"
              className="text-3xl font-display font-semibold text-slate-900 font-mono-tabular"
            >
              {pendingPrepareItems.length}
            </p>
            <p className="text-xs text-slate-500">
              {pendingPrepareItems.length > 0
                ? 'Paylaşım kuyruğunda işlem bekliyor'
                : 'Bekleyen taslak bulunmuyor'}
            </p>
          </div>

          <div className="p-6 space-y-2">
            <p className="text-xs font-medium text-slate-500">Telegram Gönderim Durumu</p>
            <p
              data-testid="metric-telegram-status"
              className={`text-lg font-display font-semibold pt-1 ${
                telegramReady ? 'text-emerald-700' : 'text-slate-800'
              }`}
            >
              {telegramReady ? 'Bağlantı Yapılandırıldı' : 'Henüz Tanımlı Değil'}
            </p>
            <p className="text-xs text-slate-500">
              <span className="font-mono-tabular">{telegramSentCount}</span> onaylı gönderim ·{' '}
              {telegramReady ? 'Onaylı yayınlamaya hazır' : 'Ayarlardan yapılandırın'}
            </p>
          </div>

          <div className="p-6 space-y-2">
            <p className="text-xs font-medium text-slate-500">Son Senkronizasyon Zamanı</p>
            <p
              data-testid="metric-last-sync"
              className={`text-lg font-display font-semibold text-slate-900 pt-1 ${
                lastSuccessfulSyncAt ? 'font-mono-tabular text-base' : ''
              }`}
            >
              {formatTurkishDateTime(lastSuccessfulSyncAt)}
            </p>
            <p className="text-xs text-slate-500">
              Kaynak: {configStatus?.feedHost || 'ogretmenbusra.com'}
            </p>
          </div>
        </div>
      </section>

      {/* Two balanced columns: Recent Materials & Recent News */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* Recent Materials */}
        <section className="bg-white border border-slate-200 rounded-xl">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Son Alınan Materyaller</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Site akışından kaydedilen en güncel ders materyalleri
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('materials')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Tümünü Gör</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {recentMaterials.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">Henüz materyal kaydı yok</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                API anahtarını yapılandırıp senkronizasyon başlattığınızda ogretmenbusra.com materyalleri burada listelenir.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentMaterials.map((item) => {
                const canonicalHref = getSafeExternalHref(item.urls.canonical);
                return (
                  <li
                    key={item.id}
                    className="px-6 py-4 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => onSelectItem(item)}
                        className="text-left min-w-0 flex-1 group focus-visible:outline-2 focus-visible:outline-teal-700 rounded"
                      >
                        <p className="text-sm font-semibold text-slate-900 group-hover:text-teal-800 transition-colors line-clamp-1">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{item.badges.class || 'Sınıf belirtilmemiş'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.badges.lesson || 'Ders belirtilmemiş'}</span>
                          {item.asset && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular text-slate-600">
                                {formatMimeShortLabel(item.asset.mimeType)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {formatTurkishDate(item.publishedAt)}
                          </span>
                        </p>
                      </button>

                      <div className="flex items-center gap-3 shrink-0 pt-0.5">
                        <span
                          className={`text-xs font-medium whitespace-nowrap ${
                            item.workflowStatus === 'draft'
                              ? 'text-teal-700'
                              : item.workflowStatus === 'archived'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                          }`}
                        >
                          {getWorkflowStatusLabel(item.workflowStatus)}
                        </span>
                        {canonicalHref && (
                          <a
                            href={canonicalHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`${item.title} sayfasını yeni sekmede aç`}
                            className="p-1.5 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Recent Education News */}
        <section className="bg-white border border-slate-200 rounded-xl">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Son Alınan Haberler</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Eğitim gündemi ve duyuru içerikleri
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('news')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Tümünü Gör</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {recentNews.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">Henüz haber kaydı yok</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                Eğitim haberleri senkronize edildiğinde en güncel başlıklar burada görünür.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentNews.map((item) => {
                const canonicalHref = getSafeExternalHref(item.urls.canonical);
                return (
                  <li
                    key={item.id}
                    className="px-6 py-4 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => onSelectItem(item)}
                        className="text-left min-w-0 flex-1 group focus-visible:outline-2 focus-visible:outline-teal-700 rounded"
                      >
                        <p className="text-sm font-semibold text-slate-900 group-hover:text-teal-800 transition-colors line-clamp-1">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{item.badges.topic || 'Eğitim Haberi'}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.asset ? `Kapak: ${item.asset.fileName}` : 'OG Yedek Kapak'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {formatTurkishDate(item.publishedAt)}
                          </span>
                        </p>
                      </button>

                      <div className="flex items-center gap-3 shrink-0 pt-0.5">
                        <span
                          className={`text-xs font-medium whitespace-nowrap ${
                            item.workflowStatus === 'draft'
                              ? 'text-teal-700'
                              : item.workflowStatus === 'archived'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                          }`}
                        >
                          {getWorkflowStatusLabel(item.workflowStatus)}
                        </span>
                        {canonicalHref && (
                          <a
                            href={canonicalHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`${item.title} haberini yeni sekmede aç`}
                            className="p-1.5 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
