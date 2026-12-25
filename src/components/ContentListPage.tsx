import { useMemo, useState } from 'react';
import { ExternalLink, FileText, Search } from 'lucide-react';
import {
  formatMimeShortLabel,
  formatTurkishDate,
  getSafeExternalHref,
  getWorkflowStatusLabel,
} from '../lib/formatters';
import type { ContentType, StoredContentItem } from '../types/content';

interface ContentListPageProps {
  contentType: ContentType;
  items: StoredContentItem[];
  onSelectItem: (item: StoredContentItem) => void;
  onOpenInStudio: (item: StoredContentItem) => void;
  onPromoteToDraft: (item: StoredContentItem) => void;
  onSyncNow: () => void;
  isSyncing: boolean;
}

type StatusFilter = 'all' | 'draft' | 'archived' | 'updated';

export function ContentListPage({
  contentType,
  items,
  onSelectItem,
  onOpenInStudio,
  onPromoteToDraft,
  onSyncNow,
  isSyncing,
}: ContentListPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [lessonFilter, setLessonFilter] = useState<string>('all');

  const typedItems = useMemo(
    () => items.filter((item) => item.type === contentType),
    [items, contentType],
  );

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of typedItems) {
      if (item.badges.class) set.add(item.badges.class);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [typedItems]);

  const lessonOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of typedItems) {
      if (item.badges.lesson) set.add(item.badges.lesson);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [typedItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr');
    return typedItems.filter((item) => {
      if (statusFilter === 'draft' && item.workflowStatus !== 'draft') return false;
      if (statusFilter === 'archived' && item.workflowStatus !== 'archived') return false;
      if (statusFilter === 'updated' && !item.hasUnpublishedUpdate) return false;
      if (classFilter !== 'all' && item.badges.class !== classFilter) return false;
      if (lessonFilter !== 'all' && item.badges.lesson !== lessonFilter) return false;

      if (q) {
        const haystack = [
          item.title,
          item.summary,
          item.slug,
          item.badges.class || '',
          item.badges.lesson || '',
          item.badges.topic || '',
          item.asset?.fileName || '',
        ]
          .join(' ')
          .toLocaleLowerCase('tr');
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [typedItems, searchQuery, statusFilter, classFilter, lessonFilter]);

  const isMaterial = contentType === 'material';

  return (
    <div className="space-y-6">
      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor={`search-${contentType}`} className="sr-only">
              İçeriklerde ara
            </label>
            <input
              id={`search-${contentType}`}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isMaterial
                  ? 'Başlık, ders, konu veya dosya adı ara...'
                  : 'Haber başlığı, özet veya konu ara...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-teal-600 transition-colors"
            />
          </div>

          {isMaterial && classOptions.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="class-filter" className="sr-only">
                Sınıf filtresi
              </label>
              <select
                id="class-filter"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-teal-600"
              >
                <option value="all">Tüm Sınıflar</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </div>
          )}

          {lessonOptions.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor={`lesson-filter-${contentType}`} className="sr-only">
                Ders filtresi
              </label>
              <select
                id={`lesson-filter-${contentType}`}
                value={lessonFilter}
                onChange={(e) => setLessonFilter(e.target.value)}
                className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-teal-600"
              >
                <option value="all">Tüm Dersler</option>
                {lessonOptions.map((lesson) => (
                  <option key={lesson} value={lesson}>
                    {lesson}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Interactive segmented filter tabs */}
        <div
          role="group"
          aria-label="Durum filtresi"
          className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0 self-start lg:self-auto"
        >
          {(
            [
              { id: 'all', label: 'Tümü' },
              { id: 'draft', label: 'Taslak' },
              { id: 'archived', label: 'Arşiv' },
              { id: 'updated', label: 'Güncellenenler' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results count line */}
      <div className="flex items-center justify-between text-xs text-slate-500 px-1">
        <span className="font-mono-tabular">
          {filteredItems.length} / {typedItems.length}{' '}
          {isMaterial ? 'materyal' : 'eğitim haberi'} gösteriliyor
        </span>
        {(searchQuery || statusFilter !== 'all' || classFilter !== 'all' || lessonFilter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
              setClassFilter('all');
              setLessonFilter('all');
            }}
            className="text-teal-700 hover:text-teal-900 font-medium"
          >
            Filtreleri Sıfırla
          </button>
        )}
      </div>

      {/* Empty State or Content Cards */}
      {typedItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center space-y-3">
          <p className="text-base font-semibold text-slate-900">
            {isMaterial ? 'Kayıtlı materyal bulunmuyor' : 'Kayıtlı eğitim haberi bulunmuyor'}
          </p>
          <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            ogretmenbusra.com akışından içerik çekmek için senkronizasyon başlatın veya Ayarlar bölümünden bağlantınızı doğrulayın.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors disabled:opacity-60"
            >
              {isSyncing ? 'Senkronize Ediliyor...' : 'Şimdi Senkronize Et'}
            </button>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800">
            Arama veya filtre ölçütlerine uygun kayıt bulunamadı
          </p>
          <p className="text-xs text-slate-500">
            Farklı bir arama kelimesi deneyebilir veya filtreleri sıfırlayabilirsiniz.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const canonicalHref = getSafeExternalHref(item.urls.canonical);
            const metaParts = [
              isMaterial ? 'Materyal' : 'Eğitim Haberi',
              item.badges.class,
              item.badges.lesson,
              item.badges.topic,
            ].filter(Boolean) as string[];

            return (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    {/* Clean unboxed metadata kicker — zero pills */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      {metaParts.map((part, idx) => (
                        <span key={`${part}-${idx}`} className="inline-flex items-center gap-2">
                          {idx > 0 && <span aria-hidden="true">·</span>}
                          <span className={idx === 0 ? 'font-medium text-slate-700' : undefined}>
                            {part}
                          </span>
                        </span>
                      ))}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        Yayın: {formatTurkishDate(item.publishedAt)}
                      </span>
                      {item.hasUnpublishedUpdate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-amber-700">
                            İçerik güncellendi (Rev. {item.revision})
                          </span>
                        </>
                      )}
                      {item.dataSource === 'demo' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-400">Örnek Veri</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-base font-semibold text-slate-900 leading-snug">
                      <button
                        type="button"
                        onClick={() => onSelectItem(item)}
                        className="text-left hover:text-teal-800 transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 rounded"
                      >
                        {item.title}
                      </button>
                    </h3>

                    <p className="text-sm text-slate-600 leading-relaxed line-clamp-2 max-w-3xl">
                      {item.summary || 'Bu içerik için kısa açıklama bulunmuyor.'}
                    </p>

                    {/* Original asset & canonical link metadata row */}
                    <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        {item.asset ? (
                          <span className="font-mono-tabular text-slate-700">
                            {item.asset.fileName} ({formatMimeShortLabel(item.asset.mimeType)})
                          </span>
                        ) : (
                          <span>
                            {isMaterial
                              ? 'Orijinal dosya ekli değil'
                              : 'Kapak görseli yok (OG yedek kullanılabilir)'}
                          </span>
                        )}
                      </span>

                      {canonicalHref && (
                        <a
                          href={canonicalHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-900 font-medium transition-colors"
                        >
                          <span>Web Sitesinde Aç</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Right Action Column */}
                  <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between lg:justify-start gap-2.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        item.workflowStatus === 'draft'
                          ? 'text-teal-700'
                          : item.workflowStatus === 'archived'
                            ? 'text-slate-500'
                            : item.workflowStatus === 'published'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                      }`}
                    >
                      Durum: {getWorkflowStatusLabel(item.workflowStatus)}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {item.workflowStatus === 'archived' && (
                        <button
                          type="button"
                          onClick={() => onPromoteToDraft(item)}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                        >
                          Taslağa Al
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenInStudio(item)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
                      >
                        Gönderi Hazırla
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectItem(item)}
                        className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        Detayı İncele
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
