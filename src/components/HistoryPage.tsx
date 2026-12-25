import { useState } from 'react';
import {
  formatTurkishDateTime,
  getPlatformStatusLabel,
} from '../lib/formatters';
import type { PublishHistoryEntry, SyncLogEntry } from '../types/content';

interface HistoryPageProps {
  syncLogs: SyncLogEntry[];
  publishHistory: PublishHistoryEntry[];
}

type HistoryTab = 'sync' | 'publish';

const MODE_LABELS: Record<SyncLogEntry['mode'], string> = {
  initial: 'İlk Senkronizasyon (Arşiv)',
  incremental: 'Artımlı Senkronizasyon',
  manual_full: 'Tam Senkronizasyon',
  demo_seed: 'Örnek Test Verisi',
};

const PLATFORM_LABELS: Record<PublishHistoryEntry['platform'], string> = {
  telegram: 'Telegram',
  instagram: 'Instagram',
  x: 'X',
  whatsapp: 'WhatsApp',
};

export function HistoryPage({ syncLogs, publishHistory }: HistoryPageProps) {
  const [activeTab, setActiveTab] = useState<HistoryTab>(() =>
    publishHistory.length > 0 ? 'publish' : 'sync',
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Geçmiş ve İşlem Kayıtları
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tüm API senkronizasyon sonuçları ve platform bazlı paylaşım durumları yerel IndexedDB üzerinde saklanır.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Geçmiş sekmeleri"
          className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sync'}
            onClick={() => setActiveTab('sync')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'sync'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Senkronizasyon Kayıtları ({syncLogs.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'publish'}
            onClick={() => setActiveTab('publish')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'publish'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Paylaşım Geçmişi ({publishHistory.length})
          </button>
        </div>
      </div>

      {activeTab === 'sync' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {syncLogs.length === 0 ? (
            <div className="px-6 py-14 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                Henüz senkronizasyon kaydı yok
              </p>
              <p className="text-xs text-slate-500">
                Üst çubuktaki “Şimdi Senkronize Et” butonunu kullandığınızda sonuçlar burada listelenir.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-3 px-5">Zaman</th>
                    <th className="py-3 px-4">Tür</th>
                    <th className="py-3 px-4">Durum</th>
                    <th className="py-3 px-4 text-right">Sayfa</th>
                    <th className="py-3 px-4 text-right">Yeni</th>
                    <th className="py-3 px-4 text-right">Güncellenen</th>
                    <th className="py-3 px-4 text-right">Arşiv</th>
                    <th className="py-3 px-5">Not / Hata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {syncLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-5 font-mono-tabular text-slate-700 whitespace-nowrap">
                        {formatTurkishDateTime(log.finishedAt)}
                      </td>
                      <td className="py-3 px-4 text-slate-800 whitespace-nowrap">
                        {MODE_LABELS[log.mode]}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium">
                        {log.status === 'success' ? (
                          <span className="text-emerald-700">Başarılı</span>
                        ) : (
                          <span className="text-red-700">
                            Hata {log.httpStatus ? `(${log.httpStatus})` : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                        {log.pagesFetched}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                        {log.addedCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                        {log.updatedCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                        {log.archivedCount}
                      </td>
                      <td className="py-3 px-5 text-slate-600 max-w-md">
                        {log.errorMessage ? (
                          <span className="text-red-700">{log.errorMessage}</span>
                        ) : (
                          <span>
                            Toplam {log.totalReceived} kayıt işlendi ({log.skippedCount} değişiklik yok).
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {publishHistory.length === 0 ? (
            <div className="px-6 py-14 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                Henüz platform paylaşım kaydı yok
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Paylaşım Hazırlama ekranından onaylı Telegram gönderimleri ve manuel paylaşım onayları (Instagram, X, WhatsApp) burada gerçek mesaj kimlikleriyle kaydedilir.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-3 px-5">Tarih</th>
                    <th className="py-3 px-4">İçerik ve ID</th>
                    <th className="py-3 px-4">Platform / Kanal</th>
                    <th className="py-3 px-4">Durum</th>
                    <th className="py-3 px-5">Mesaj Kimliği / Hata Notu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {publishHistory.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-mono-tabular text-slate-700 whitespace-nowrap">
                        {formatTurkishDateTime(entry.timestamp)}
                      </td>
                      <td className="py-3 px-4 max-w-sm">
                        <p className="text-slate-900 font-medium truncate" title={entry.contentTitle}>
                          {entry.contentTitle}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-slate-400 mt-0.5 truncate">
                          {entry.contentId}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        <span className="font-medium text-slate-900">
                          {PLATFORM_LABELS[entry.platform]}
                        </span>
                        {entry.channelInfo && (
                          <span className="block text-[11px] text-slate-500">
                            {entry.channelInfo}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium">
                        <span
                          className={
                            entry.status === 'telegram_sent' || entry.status === 'manual_completed'
                              ? 'text-emerald-700'
                              : entry.status === 'unverified'
                                ? 'text-amber-700'
                                : entry.status === 'error'
                                  ? 'text-red-700'
                                  : 'text-slate-700'
                          }
                        >
                          {getPlatformStatusLabel(entry.status)}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-slate-600 max-w-md">
                        {entry.messageId ? (
                          <span className="font-mono-tabular text-slate-800">
                            message_id: {entry.messageId}
                          </span>
                        ) : entry.errorMessage ? (
                          <span className="text-red-700">{entry.errorMessage}</span>
                        ) : (
                          <span>{entry.note || '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
