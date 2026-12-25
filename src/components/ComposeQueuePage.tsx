import { useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import {
  formatMimeShortLabel,
  formatTurkishDate,
  getWorkflowStatusLabel,
} from '../lib/formatters';
import type {
  PublishHistoryEntry,
  ServerConfigStatus,
  StoredContentItem,
  TelegramConnectionTestResult,
  TelegramSendResponse,
  WorkflowStatus,
} from '../types/content';
import type { NavSection } from './Sidebar';
import { SocialStudioWorkspace } from './SocialStudioWorkspace';

interface ComposeQueuePageProps {
  items: StoredContentItem[];
  activeStudioItemId: string | null;
  configStatus: ServerConfigStatus | null;
  telegramTestResult: TelegramConnectionTestResult | null;
  publishHistory: PublishHistoryEntry[];
  onTestTelegram: () => Promise<TelegramConnectionTestResult>;
  onRecordTelegramOutcome: (payload: {
    item: StoredContentItem;
    response: TelegramSendResponse;
    channelLabel: string;
  }) => Promise<void>;
  onSelectStudioItem: (id: string | null) => void;
  onSelectItemDetail: (item: StoredContentItem) => void;
  onChangeWorkflowStatus: (item: StoredContentItem, status: WorkflowStatus) => void;
  onNavigate: (section: NavSection) => void;
}

export function ComposeQueuePage({
  items,
  activeStudioItemId,
  configStatus,
  telegramTestResult,
  publishHistory,
  onTestTelegram,
  onRecordTelegramOutcome,
  onSelectStudioItem,
  onSelectItemDetail,
  onChangeWorkflowStatus,
  onNavigate,
}: ComposeQueuePageProps) {
  const [sourceScope, setSourceScope] = useState<'queue' | 'all'>('queue');

  const queueItems = useMemo(
    () =>
      items.filter(
        (item) =>
          item.workflowStatus === 'draft' ||
          item.workflowStatus === 'ready' ||
          item.workflowStatus === 'waiting_manual' ||
          item.hasUnpublishedUpdate,
      ),
    [items],
  );

  // If user navigated here directly for an archived item, show all items without mutating its status
  const activeItem = useMemo(() => {
    if (activeStudioItemId) {
      const exact = items.find((i) => i.id === activeStudioItemId);
      if (exact) return exact;
    }
    if (sourceScope === 'queue' && queueItems.length > 0) {
      return queueItems[0];
    }
    return items[0] ?? null;
  }, [activeStudioItemId, items, queueItems, sourceScope]);

  const pickerItems = sourceScope === 'queue' && queueItems.length > 0 ? queueItems : items;

  if (items.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center space-y-3">
        <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
          <Layers className="w-5 h-5" aria-hidden="true" />
        </div>
        <p className="text-base font-semibold text-slate-900">
          Henüz hazırlanacak içerik bulunmuyor
        </p>
        <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
          ogretmenbusra.com akışından içerikleri senkronize ettikten sonra burada her içerik için 4 platforma özel görsel ve metin üretebilirsiniz.
        </p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors"
          >
            Genel Bakışa Dön
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Compact Content Selector Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
          <label
            htmlFor="studio-content-select"
            className="text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
          >
            Hazırlanacak İçerik:
          </label>
          <select
            id="studio-content-select"
            value={activeItem?.id || ''}
            onChange={(e) => onSelectStudioItem(e.target.value)}
            className="flex-1 min-w-0 max-w-2xl px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600"
          >
            {pickerItems.map((entry) => (
              <option key={entry.id} value={entry.id}>
                [{entry.type === 'material' ? 'Materyal' : 'Haber'} ·{' '}
                {getWorkflowStatusLabel(entry.workflowStatus)}] {entry.title} (
                {entry.asset ? formatMimeShortLabel(entry.asset.mimeType) : 'OG'} ·{' '}
                {formatTurkishDate(entry.publishedAt)})
              </option>
            ))}
          </select>
        </div>

        <div
          role="group"
          aria-label="İçerik listesi kapsamı"
          className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0 self-start lg:self-auto"
        >
          <button
            type="button"
            onClick={() => {
              setSourceScope('queue');
              if (queueItems.length > 0 && !queueItems.some((i) => i.id === activeItem?.id)) {
                onSelectStudioItem(queueItems[0].id);
              }
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              sourceScope === 'queue'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kuyruk ({queueItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSourceScope('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              sourceScope === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tümü / Arşiv Dahil ({items.length})
          </button>
        </div>
      </section>

      {activeItem && (
        <SocialStudioWorkspace
          item={activeItem}
          configStatus={configStatus}
          telegramTestResult={telegramTestResult}
          publishHistory={publishHistory}
          onTestTelegram={onTestTelegram}
          onRecordTelegramOutcome={onRecordTelegramOutcome}
          onChangeWorkflowStatus={onChangeWorkflowStatus}
          onOpenDetail={onSelectItemDetail}
        />
      )}
    </div>
  );
}
