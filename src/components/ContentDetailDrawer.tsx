import { useEffect, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileWarning,
  Image as ImageIcon,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  buildOgFallbackUrl,
  buildSafeProxyDownloadUrl,
  inspectAssetViaProxy,
} from '../lib/apiClient';
import {
  formatBytes,
  formatMimeShortLabel,
  formatTurkishDateTime,
  getSafeExternalHref,
  getWorkflowStatusLabel,
} from '../lib/formatters';
import type {
  AssetInspectResult,
  LocalFileFallback,
  StoredContentItem,
  WorkflowStatus,
} from '../types/content';

interface ContentDetailDrawerProps {
  item: StoredContentItem | null;
  onClose: () => void;
  onChangeWorkflowStatus: (item: StoredContentItem, status: WorkflowStatus) => void;
  onAttachLocalFallback: (item: StoredContentItem, fileInfo: LocalFileFallback) => void;
  onOpenInStudio: (item: StoredContentItem) => void;
}

export function ContentDetailDrawer({
  item,
  onClose,
  onChangeWorkflowStatus,
  onAttachLocalFallback,
  onOpenInStudio,
}: ContentDetailDrawerProps) {
  const [inspectState, setInspectState] = useState<'idle' | 'loading' | 'done'>('idle');
  const [inspectResult, setInspectResult] = useState<AssetInspectResult | null>(null);
  const [showOgPreview, setShowOgPreview] = useState(false);
  const [ogLoadError, setOgLoadError] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  useEffect(() => {
    setInspectState('idle');
    setInspectResult(null);
    setShowOgPreview(false);
    setOgLoadError(false);
    setUploadNotice(null);
  }, [item?.id]);

  if (!item) return null;

  const canonicalHref = getSafeExternalHref(item.urls.canonical);
  const ogProxyUrl = buildOgFallbackUrl(item.type, item.slug);
  const directDownloadHref = item.asset ? getSafeExternalHref(item.asset.downloadUrl) : null;

  const handleVerifyRemoteAsset = async () => {
    if (!item.asset) return;
    setInspectState('loading');
    try {
      const result = await inspectAssetViaProxy(item.asset.downloadUrl);
      setInspectResult(result);
    } catch {
      setInspectResult({
        ok: false,
        message: 'Yerel sunucu üzerinden dosya doğrulama isteği başarısız oldu.',
      });
    } finally {
      setInspectState('done');
    }
  };

  const handleLocalFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const allowedExtensions = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.docx', '.zip'];
    const lowerName = file.name.toLowerCase();
    const isValidExt = allowedExtensions.some((ext) => lowerName.endsWith(ext));
    if (!isValidExt) {
      setUploadNotice(
        'Desteklenmeyen dosya uzantısı. Yalnızca PDF, JPG, JPEG, PNG, WEBP, DOCX veya ZIP seçilebilir.',
      );
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setUploadNotice('Dosya boyutu 25 MB sınırını aşıyor.');
      return;
    }

    const fallback: LocalFileFallback = {
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      uploadedAt: new Date().toISOString(),
    };
    onAttachLocalFallback(item, fallback);
    setUploadNotice(`Yerel yedek dosya eklendi: ${file.name}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-drawer-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/35 transition-opacity"
        aria-hidden="true"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 flex items-center gap-2">
              <span>{item.type === 'material' ? 'Materyal Detayı' : 'Eğitim Haberi Detayı'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{item.id}</span>
            </p>
            <h2
              id="detail-drawer-title"
              className="text-base font-semibold text-slate-900 truncate mt-0.5"
            >
              {item.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Detay panelini kapat"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {item.dataSource === 'demo' && (
            <div className="px-4 py-3 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700">
              Bu kayıt <strong>örnek geliştirme verisidir</strong>. Gerçek ogretmenbusra.com verisi değildir.
            </div>
          )}

          {/* Summary & Core Metadata */}
          <section className="space-y-3">
            <p className="text-sm text-slate-700 leading-relaxed">
              {item.summary || 'Bu içerik için açıklama girilmemiş.'}
            </p>

            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 pt-3 border-t border-slate-100 text-xs">
              <div>
                <dt className="text-slate-400">Sınıf</dt>
                <dd className="text-slate-900 font-medium mt-0.5">
                  {item.badges.class || 'Belirtilmemiş'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Ders</dt>
                <dd className="text-slate-900 font-medium mt-0.5">
                  {item.badges.lesson || 'Belirtilmemiş'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Konu</dt>
                <dd className="text-slate-900 font-medium mt-0.5">
                  {item.badges.topic || 'Belirtilmemiş'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Yayın Tarihi</dt>
                <dd className="text-slate-900 font-mono-tabular mt-0.5">
                  {formatTurkishDateTime(item.publishedAt)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Son Güncelleme (updatedAt)</dt>
                <dd className="text-slate-900 font-mono-tabular mt-0.5">
                  {formatTurkishDateTime(item.updatedAt)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Revizyon / Durum</dt>
                <dd className="text-slate-900 font-medium mt-0.5">
                  Rev. {item.revision} · {getWorkflowStatusLabel(item.workflowStatus)}
                </dd>
              </div>
            </dl>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              {canonicalHref && (
                <a
                  href={canonicalHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors"
                >
                  <span>Orijinal Sayfayı Aç</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenInStudio(item);
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors"
              >
                Sosyal Gönderi Hazırla
              </button>

              {item.workflowStatus === 'archived' ? (
                <button
                  type="button"
                  onClick={() => onChangeWorkflowStatus(item, 'draft')}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100 transition-colors"
                >
                  Paylaşım Taslağına Al
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onChangeWorkflowStatus(item, 'archived')}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Arşive Taşı
                </button>
              )}
            </div>
          </section>

          {/* Secure File Access Section (FAZ 1.D) */}
          <section className="pt-5 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Güvenli Dosya Erişimi (Sunucu Proxy)
              </h3>
              <span className="text-xs text-slate-500">
                Yalnızca HTTPS · r2.ogretmenbusra.com / ogretmenbusra.com
              </span>
            </div>

            {item.asset ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {item.asset.fileName}
                    </p>
                    <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                      {formatMimeShortLabel(item.asset.mimeType)} · {item.asset.mimeType}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleVerifyRemoteAsset}
                      disabled={inspectState === 'loading'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 transition-colors disabled:opacity-60"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                      <span>
                        {inspectState === 'loading' ? 'Kontrol Ediliyor...' : 'Proxy ile Doğrula'}
                      </span>
                    </button>
                    <a
                      href={buildSafeProxyDownloadUrl(
                        item.asset.downloadUrl,
                        item.asset.fileName,
                        true,
                      )}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Güvenli İndir</span>
                    </a>
                  </div>
                </div>

                {inspectResult && (
                  <div
                    className={`p-3 rounded-lg text-xs border ${
                      inspectResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    {inspectResult.ok ? (
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-medium">Kaynak dosya sunucu tarafından doğrulandı</p>
                          <p className="font-mono-tabular mt-0.5 text-emerald-800">
                            Sunucu: {inspectResult.host} · MIME: {inspectResult.mimeType} · Boyut:{' '}
                            {formatBytes(inspectResult.contentLength)}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2">
                        <FileWarning className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="font-medium">{inspectResult.message}</p>
                          {directDownloadHref && (
                            <p>
                              Alternatif olarak{' '}
                              <a
                                href={directDownloadHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline font-medium"
                              >
                                doğrudan kaynağa gitmeyi
                              </a>{' '}
                              veya aşağıdan yerel dosya yüklemeyi kullanabilirsiniz.
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Bu kayıtta API üzerinden gelen bir dosya bağlantısı (`asset`) bulunmuyor.
              </p>
            )}

            {/* Local File Upload Fallback */}
            <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-white space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Yerel Dosya Yükleme Yedeği
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sunucu üzerinden dosya alınamazsa bilgisayarınızdan PDF, JPG, DOCX veya ZIP seçebilirsiniz.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer transition-colors whitespace-nowrap shrink-0">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Yerel Dosya Seç</span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.zip"
                    onChange={handleLocalFileChange}
                    className="sr-only"
                  />
                </label>
              </div>

              {item.localFallbackFile && (
                <p className="text-xs text-emerald-800 font-mono-tabular">
                  Kayıtlı yerel yedek: {item.localFallbackFile.fileName} (
                  {formatBytes(item.localFallbackFile.sizeBytes)})
                </p>
              )}

              {uploadNotice && <p className="text-xs text-slate-700">{uploadNotice}</p>}
            </div>
          </section>

          {/* OG Backup Cover Service (explicitly labeled as fallback, not PDF page 1) */}
          <section className="pt-5 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Yedek OG Kapak Servisi (1200×630)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Orijinal dosya önizlemesi bulunamazsa yedek kapak olarak kullanılır; PDF ilk sayfası yerine geçmez.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOgLoadError(false);
                  setShowOgPreview((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showOgPreview ? 'Önizlemeyi Gizle' : 'OG Yedek Görseli Getir'}</span>
              </button>
            </div>

            {showOgPreview && (
              <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                {ogLoadError ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    OG kapak görseli bu slug için yüklenemedi (`ogretmenbusra.com/api/og?type={item.type}&slug={item.slug}`).
                  </div>
                ) : (
                  <img
                    src={ogProxyUrl}
                    alt={`${item.title} yedek OG kapak görseli`}
                    referrerPolicy="no-referrer"
                    onError={() => setOgLoadError(true)}
                    className="w-full aspect-[1200/630] object-cover"
                  />
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
