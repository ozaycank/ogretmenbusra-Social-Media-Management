import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  RefreshCw,
  RotateCcw,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { sendTelegramPostToServer } from '../lib/apiClient';
import {
  MAX_PREVIEW_FILE_BYTES,
  resolveItemPreviewAsset,
  type ResolvedPreviewAsset,
} from '../lib/filePreviewEngine';
import { formatBytes, formatTurkishDateTime, getWorkflowStatusLabel } from '../lib/formatters';
import {
  generatePlatformTemplates,
  X_MAX_CHARS,
} from '../lib/socialTemplates';
import {
  renderAllPlatformVisuals,
  VISUAL_FORMAT_SPECS,
  type RenderedSocialVisual,
  type VisualFormatId,
} from '../lib/socialVisualEngine';
import {
  loadSocialDraft,
  saveSocialDraft,
  type SocialDraftRecord,
} from '../lib/storage';
import {
  buildPublishTransactionId,
  findSentTelegramRecordForCurrentRevision,
  findUnverifiedTelegramRecordForCurrentRevision,
  getTelegramInlineButtonLabel,
  prepareTelegramPhotoBlob,
  TELEGRAM_MAX_CAPTION_CHARS,
} from '../lib/telegramPublish';
import { buildXIntentUrl } from '../lib/utm';
import type {
  PublishHistoryEntry,
  ServerConfigStatus,
  StoredContentItem,
  TelegramConnectionTestResult,
  TelegramSendResponse,
  WorkflowStatus,
} from '../types/content';

interface SocialStudioWorkspaceProps {
  item: StoredContentItem;
  configStatus: ServerConfigStatus | null;
  telegramTestResult: TelegramConnectionTestResult | null;
  publishHistory: PublishHistoryEntry[];
  onTestTelegram: () => Promise<TelegramConnectionTestResult>;
  onRecordTelegramOutcome: (payload: {
    item: StoredContentItem;
    response: TelegramSendResponse;
    channelLabel: string;
  }) => Promise<void>;
  onChangeWorkflowStatus: (item: StoredContentItem, status: WorkflowStatus) => void;
  onOpenDetail: (item: StoredContentItem) => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }

  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', 'true');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function triggerPngDownload(visual: RenderedSocialVisual): void {
  const link = document.createElement('a');
  link.href = visual.dataUrl;
  link.download = visual.fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function SocialStudioWorkspace({
  item,
  configStatus,
  telegramTestResult,
  publishHistory,
  onTestTelegram,
  onRecordTelegramOutcome,
  onChangeWorkflowStatus,
  onOpenDetail,
}: SocialStudioWorkspaceProps) {
  const templates = useMemo(() => generatePlatformTemplates(item), [item]);

  const [telegramText, setTelegramText] = useState(templates.telegram);
  const [instagramText, setInstagramText] = useState(templates.instagram);
  const [instagramStoryText, setInstagramStoryText] = useState(templates.instagramStory);
  const [xText, setXText] = useState(templates.x);
  const [whatsappText, setWhatsappText] = useState(templates.whatsapp);

  const [instagramView, setInstagramView] = useState<'post' | 'story'>('post');
  const [localTestFile, setLocalTestFile] = useState<File | null>(null);
  const [selectedZipPath, setSelectedZipPath] = useState<string | null>(null);
  const [localUploadError, setLocalUploadError] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState(true);
  const [previewAsset, setPreviewAsset] = useState<ResolvedPreviewAsset | null>(null);
  const [visuals, setVisuals] = useState<Record<VisualFormatId, RenderedSocialVisual> | null>(
    null,
  );
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadedKey, setDownloadedKey] = useState<string | null>(null);
  const [draftLoadedForId, setDraftLoadedForId] = useState<string | null>(null);

  // Telegram explicit confirmation & sending state (FAZ 3)
  const [telegramModalOpen, setTelegramModalOpen] = useState(false);
  const [telegramForceResend, setTelegramForceResend] = useState(false);
  const [isSendingTelegram, setIsSendingTelegram] = useState(false);
  const [isCheckingChannelForModal, setIsCheckingChannelForModal] = useState(false);
  const [telegramFeedback, setTelegramFeedback] = useState<TelegramSendResponse | null>(null);
  const telegramSubmitLockRef = useRef(false);

  const runCounterRef = useRef(0);

  // Hydrate saved captions & ZIP selection from IndexedDB when active item changes
  useEffect(() => {
    let active = true;
    setLocalTestFile(null);
    setLocalUploadError(null);
    setDraftLoadedForId(null);
    setTelegramModalOpen(false);
    setTelegramForceResend(false);
    setTelegramFeedback(null);

    async function hydrateDraft() {
      const defaults = generatePlatformTemplates(item);
      const saved = await loadSocialDraft(item.id);
      if (!active) return;

      if (saved) {
        setTelegramText(saved.telegramText);
        setInstagramText(saved.instagramText);
        setInstagramStoryText(saved.instagramStoryText);
        setXText(saved.xText);
        setWhatsappText(saved.whatsappText);
        setSelectedZipPath(saved.selectedZipEntryPath);
      } else {
        setTelegramText(defaults.telegram);
        setInstagramText(defaults.instagram);
        setInstagramStoryText(defaults.instagramStory);
        setXText(defaults.x);
        setWhatsappText(defaults.whatsapp);
        setSelectedZipPath(null);
      }
      setDraftLoadedForId(item.id);
    }

    void hydrateDraft();
    return () => {
      active = false;
    };
  }, [item]);

  // Persist user text edits to IndexedDB (debounced lightly)
  useEffect(() => {
    if (draftLoadedForId !== item.id) return;
    const timer = window.setTimeout(() => {
      const record: SocialDraftRecord = {
        contentId: item.id,
        telegramText,
        instagramText,
        instagramStoryText,
        xText,
        whatsappText,
        selectedZipEntryPath: selectedZipPath,
        updatedAt: new Date().toISOString(),
      };
      void saveSocialDraft(record);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [
    draftLoadedForId,
    item.id,
    telegramText,
    instagramText,
    instagramStoryText,
    xText,
    whatsappText,
    selectedZipPath,
  ]);

  const regenerateVisuals = useCallback(async () => {
    const runId = ++runCounterRef.current;
    setIsGenerating(true);
    setRenderError(null);

    try {
      const resolved = await resolveItemPreviewAsset(item, {
        localFile: localTestFile,
        selectedZipEntryPath: selectedZipPath,
      });
      if (runId !== runCounterRef.current) return;
      setPreviewAsset(resolved);

      if (resolved.selectedZipEntryPath && resolved.selectedZipEntryPath !== selectedZipPath) {
        setSelectedZipPath(resolved.selectedZipEntryPath);
      }

      const rendered = await renderAllPlatformVisuals(item, resolved);
      if (runId !== runCounterRef.current) return;
      setVisuals(rendered);
    } catch (err) {
      if (runId !== runCounterRef.current) return;
      setRenderError(
        err instanceof Error
          ? err.message
          : 'Görsel önizleme üretilirken beklenmeyen bir hata oluştu.',
      );
    } finally {
      if (runId === runCounterRef.current) {
        setIsGenerating(false);
      }
    }
  }, [item, localTestFile, selectedZipPath]);

  useEffect(() => {
    if (draftLoadedForId !== item.id) return;
    void regenerateVisuals();
  }, [draftLoadedForId, item.id, regenerateVisuals]);

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    }
  };

  const handleDownload = (formatId: VisualFormatId) => {
    if (!visuals) return;
    const visual = visuals[formatId];
    triggerPngDownload(visual);
    setDownloadedKey(formatId);
    window.setTimeout(() => {
      setDownloadedKey((prev) => (prev === formatId ? null : prev));
    }, 2000);
  };

  const handleResetTemplates = () => {
    const defaults = generatePlatformTemplates(item);
    setTelegramText(defaults.telegram);
    setInstagramText(defaults.instagram);
    setInstagramStoryText(defaults.instagramStory);
    setXText(defaults.x);
    setWhatsappText(defaults.whatsapp);
  };

  const handleLocalFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const allowed = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.docx', '.zip'];
    const lower = file.name.toLowerCase();
    if (!allowed.some((ext) => lower.endsWith(ext))) {
      setLocalUploadError(
        'Desteklenmeyen dosya türü. Yalnızca PDF, JPG, JPEG, PNG, WEBP, DOCX veya ZIP dosyaları önizlenebilir.',
      );
      return;
    }

    if (file.size > MAX_PREVIEW_FILE_BYTES) {
      setLocalUploadError('Seçilen dosya 25 MB güvenlik sınırını aşıyor.');
      return;
    }

    setLocalUploadError(null);
    setSelectedZipPath(null);
    setLocalTestFile(file);
  };

  const activeIgVisual =
    visuals && (instagramView === 'post' ? visuals.instagram_post : visuals.instagram_story);
  const xCharCount = xText.length;
  const xOverLimit = xCharCount > X_MAX_CHARS;
  const xIntentHref = buildXIntentUrl(xText);

  const telegramCharCount = telegramText.length;
  const telegramOverLimit = telegramCharCount > TELEGRAM_MAX_CAPTION_CHARS;
  const telegramEnvConfigured = Boolean(
    configStatus?.telegramBotConfigured && configStatus?.telegramChannelConfigured,
  );
  const telegramButtonLabel = getTelegramInlineButtonLabel(item.type);
  const telegramTxId = useMemo(
    () =>
      buildPublishTransactionId({
        contentId: item.id,
        updatedAt: item.updatedAt,
        platform: 'telegram',
        revision: item.revision,
      }),
    [item.id, item.revision, item.updatedAt],
  );
  const existingSentTelegram = useMemo(
    () => findSentTelegramRecordForCurrentRevision(item, publishHistory),
    [item, publishHistory],
  );
  const existingUnverifiedTelegram = useMemo(
    () => findUnverifiedTelegramRecordForCurrentRevision(item, publishHistory),
    [item, publishHistory],
  );
  const targetChannelDisplay = telegramTestResult?.channel
    ? `${telegramTestResult.channel.title}${
        telegramTestResult.channel.username ? ` (${telegramTestResult.channel.username})` : ''
      }`
    : telegramEnvConfigured
      ? 'Yapılandırılmış Telegram Kanalı'
      : 'Tanımlı değil (TELEGRAM_CHANNEL_ID eksik)';

  const handleOpenTelegramConfirm = async (forceResend = false) => {
    if (!visuals?.telegram || isGenerating || isSendingTelegram) return;
    setTelegramForceResend(forceResend);
    setTelegramModalOpen(true);

    // Run read-only channel lookup if not yet fetched so the user sees the exact channel title
    if (!telegramTestResult && telegramEnvConfigured) {
      setIsCheckingChannelForModal(true);
      try {
        await onTestTelegram();
      } finally {
        setIsCheckingChannelForModal(false);
      }
    }
  };

  const handleConfirmSendTelegram = async () => {
    if (telegramSubmitLockRef.current || isSendingTelegram || !visuals?.telegram) return;
    if (!telegramText.trim() || telegramOverLimit) return;

    telegramSubmitLockRef.current = true;
    setIsSendingTelegram(true);
    setTelegramFeedback(null);

    try {
      const prepared = await prepareTelegramPhotoBlob(
        visuals.telegram.dataUrl,
        visuals.telegram.fileName,
      );

      if (!prepared.ok) {
        const localErr: TelegramSendResponse = {
          ok: false,
          outcome: 'error',
          httpStatus: 413,
          code: 'FILE_TOO_LARGE',
          message: prepared.message,
          transactionId: telegramTxId,
          sentAt: new Date().toISOString(),
        };
        setTelegramFeedback(localErr);
        await onRecordTelegramOutcome({
          item,
          response: localErr,
          channelLabel: targetChannelDisplay,
        });
        setTelegramModalOpen(false);
        return;
      }

      const response = await sendTelegramPostToServer({
        photoBlob: prepared.blob,
        photoFileName: prepared.fileName,
        caption: telegramText.trim(),
        buttonText: telegramButtonLabel,
        buttonUrl: templates.utmUrls.telegram,
        transactionId: telegramTxId,
        forceResend: telegramForceResend,
      });

      setTelegramFeedback(response);
      await onRecordTelegramOutcome({
        item,
        response,
        channelLabel:
          response.channelTitle ||
          (telegramTestResult?.channel
            ? `${telegramTestResult.channel.title}${
                telegramTestResult.channel.username ? ` (${telegramTestResult.channel.username})` : ''
              }`
            : targetChannelDisplay),
      });
      setTelegramModalOpen(false);
    } catch {
      // Network interrupted before HTTP response arrived: NEVER auto-retry; mark unverified!
      const unverifiedRes: TelegramSendResponse = {
        ok: false,
        outcome: 'unverified',
        httpStatus: 504,
        code: 'OUTCOME_UNVERIFIED',
        message:
          'Sonuç doğrulanamadı: Sunucu yanıtı alınamadan bağlantı kesildi. Çift paylaşımı önlemek için otomatik tekrar deneme yapılmadı; lütfen Telegram kanalınızı kontrol edin.',
        transactionId: telegramTxId,
        sentAt: new Date().toISOString(),
      };
      setTelegramFeedback(unverifiedRes);
      await onRecordTelegramOutcome({
        item,
        response: unverifiedRes,
        channelLabel: targetChannelDisplay,
      });
      setTelegramModalOpen(false);
    } finally {
      setIsSendingTelegram(false);
      telegramSubmitLockRef.current = false;
    }
  };

  return (
    <div className="space-y-6">
      {/* Selected Item Header & Source File Preview Control Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-medium text-slate-700">
                {item.type === 'material' ? 'Materyal' : 'Eğitim Haberi'}
              </span>
              {item.badges.class && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.badges.class}</span>
                </>
              )}
              {item.badges.lesson && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.badges.lesson}</span>
                </>
              )}
              {item.badges.topic && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.badges.topic}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Durum: {getWorkflowStatusLabel(item.workflowStatus)}</span>
            </div>

            <h2 className="text-lg font-display font-semibold text-slate-900 leading-snug">
              {item.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenDetail(item)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              İçerik Detayı
            </button>
            <button
              type="button"
              onClick={handleResetTemplates}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Metinleri Sıfırla</span>
            </button>
            {item.workflowStatus === 'draft' && (
              <button
                type="button"
                onClick={() => onChangeWorkflowStatus(item, 'ready')}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                Hazır İşaretle
              </button>
            )}
          </div>
        </div>

        {/* File Source & ZIP Entry Selector Strip */}
        <div className="pt-4 border-t border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {/* Compact Source Thumbnail */}
            <div className="w-14 h-16 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
              {isGenerating ? (
                <RefreshCw className="w-4 h-4 text-slate-400 animate-spin" aria-hidden="true" />
              ) : previewAsset?.dataUrl ? (
                <img
                  src={previewAsset.dataUrl}
                  alt="Kaynak dosya önizlemesi"
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-[10px] font-mono-tabular text-slate-400 text-center px-1">
                  Kapak
                </span>
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold text-slate-900" data-testid="preview-source-label">
                {isGenerating
                  ? 'Kaynak dosya işleniyor ve görseller üretiliyor...'
                  : previewAsset?.sourceLabel || 'Önizleme hazırlanıyor'}
              </p>
              <p className="text-xs text-slate-500 font-mono-tabular truncate">
                {localTestFile
                  ? `Yerel dosya: ${localTestFile.name} (${formatBytes(localTestFile.size)})`
                  : item.asset
                    ? `Kaynak: ${item.asset.fileName} (${item.asset.mimeType})`
                    : 'API kaydında dosya yok · Yedek kapak devrede'}
              </p>
              {previewAsset && previewAsset.width > 0 && (
                <p className="text-[11px] text-slate-400 font-mono-tabular">
                  Önizleme çözünürlüğü: {previewAsset.width}×{previewAsset.height}px
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* ZIP File Picker when archive contains multiple previewable items */}
            {previewAsset?.zipEntries && previewAsset.zipEntries.length > 0 && (
              <div className="flex items-center gap-2">
                <FileArchive className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                <label htmlFor="zip-entry-select" className="text-xs font-medium text-slate-700 whitespace-nowrap">
                  ZIP İçeriği ({previewAsset.zipEntries.length}):
                </label>
                <select
                  id="zip-entry-select"
                  value={selectedZipPath || previewAsset.selectedZipEntryPath || ''}
                  onChange={(e) => setSelectedZipPath(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 max-w-[230px] focus:outline-none focus:border-teal-600"
                >
                  {previewAsset.zipEntries.map((entry) => (
                    <option key={entry.path} value={entry.path}>
                      [{entry.kind.toUpperCase()}] {entry.fileName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Yerel Dosya ile Önizle</span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.zip"
                onChange={handleLocalFileUpload}
                aria-label="Yerel dosya ile önizle"
                className="sr-only"
              />
            </label>

            {localTestFile && (
              <button
                type="button"
                onClick={() => {
                  setLocalTestFile(null);
                  setSelectedZipPath(null);
                  setLocalUploadError(null);
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
              >
                Orijinal Dosyaya Dön
              </button>
            )}

            <button
              type="button"
              onClick={() => void regenerateVisuals()}
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Görselleri Yenile</span>
            </button>
          </div>
        </div>

        {(localUploadError || renderError || previewAsset?.warningMessage) && (
          <div
            role="status"
            className={`px-4 py-3 rounded-lg border text-xs flex items-start gap-2 ${
              localUploadError || renderError
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{localUploadError || renderError || previewAsset?.warningMessage}</span>
          </div>
        )}
      </section>

      {/* Four-Platform Studio Grid (all 4 platforms visible on one page) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* 1. TELEGRAM CARD */}
        <article
          data-testid="platform-card-telegram"
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Telegram</h3>
              <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                {VISUAL_FORMAT_SPECS.telegram.aspectDescription} · Bot API (sendPhoto)
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleDownload('telegram')}
                disabled={!visuals || isGenerating}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {downloadedKey === 'telegram' ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{downloadedKey === 'telegram' ? 'İndirildi' : 'PNG İndir'}</span>
              </button>

              <button
                type="button"
                data-testid="telegram-send-trigger"
                onClick={() => void handleOpenTelegramConfirm(false)}
                disabled={
                  !visuals ||
                  isGenerating ||
                  isSendingTelegram ||
                  telegramOverLimit ||
                  !telegramText.trim() ||
                  Boolean(existingSentTelegram)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isSendingTelegram
                    ? 'Gönderiliyor...'
                    : existingSentTelegram
                      ? 'Bu Revizyon Gönderildi'
                      : "Telegram'a Gönder"}
                </span>
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-center min-h-[260px]">
            {visuals?.telegram ? (
              <img
                src={visuals.telegram.dataUrl}
                alt={`Telegram görseli (${visuals.telegram.width}x${visuals.telegram.height})`}
                data-testid="visual-img-telegram"
                data-width={visuals.telegram.width}
                data-height={visuals.telegram.height}
                className="max-h-[300px] w-auto rounded shadow-xs object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">Telegram görseli hazırlanıyor...</span>
            )}
          </div>

          {/* Inline URL Button preview */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 truncate">
              <strong className="text-slate-800">Inline URL Butonu:</strong> {telegramButtonLabel}
            </span>
            <a
              href={templates.utmUrls.telegram}
              target="_blank"
              rel="noopener noreferrer"
              className="text-teal-700 hover:text-teal-900 font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Bağlantı</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>

          {/* Status banners: Already sent / Unverified / Latest response */}
          {existingSentTelegram && (
            <div
              data-testid="telegram-already-sent-banner"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold">
                    Bu içerik revizyonu Telegram’a gönderildi (message_id:{' '}
                    <span className="font-mono-tabular">{existingSentTelegram.messageId}</span>)
                  </p>
                  <p className="text-[11px] opacity-85 mt-0.5">
                    {formatTurkishDateTime(existingSentTelegram.timestamp)}
                    {existingSentTelegram.channelInfo ? ` · ${existingSentTelegram.channelInfo}` : ''}
                    {' · '}Aynı revizyonun yanlışlıkla tekrar gönderilmesi kilitlidir.
                  </p>
                </div>
              </div>
              {item.hasUnpublishedUpdate && (
                <button
                  type="button"
                  onClick={() => void handleOpenTelegramConfirm(true)}
                  className="px-2.5 py-1 rounded border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100 font-medium whitespace-nowrap"
                >
                  Güncel Haliyle Yeniden Gönder
                </button>
              )}
            </div>
          )}

          {existingUnverifiedTelegram && !existingSentTelegram && (
            <div
              role="alert"
              data-testid="telegram-unverified-banner"
              className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 space-y-1.5"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>Sonuç Doğrulanamadı — Telegram kanalını kontrol edin</span>
              </div>
              <p className="leading-relaxed">
                Önceki gönderim isteği zaman aşımına uğradı veya yanıt alınamadı. Çift paylaşımı önlemek için otomatik tekrar deneme yapılmadı. Kanalınızda gönderi görünmüyorsa “Telegram’a Gönder” butonuyla manuel onay vererek tekrar gönderebilirsiniz.
              </p>
            </div>
          )}

          {telegramFeedback && !telegramFeedback.ok && telegramFeedback.outcome !== 'unverified' && (
            <div
              role="alert"
              data-testid="telegram-error-banner"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{telegramFeedback.message}</span>
            </div>
          )}

          <div className="space-y-2 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="caption-telegram" className="text-xs font-medium text-slate-700">
                Telegram Açıklaması (Düzenlenebilir)
              </label>
              <div className="flex items-center gap-3">
                <span
                  data-testid="telegram-char-count"
                  className={`text-xs font-mono-tabular font-medium ${
                    telegramOverLimit
                      ? 'text-red-700'
                      : telegramCharCount > 900
                        ? 'text-amber-700'
                        : 'text-slate-500'
                  }`}
                >
                  {telegramCharCount} / {TELEGRAM_MAX_CAPTION_CHARS}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy('telegram', telegramText)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 transition-colors"
                >
                  {copiedKey === 'telegram' ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedKey === 'telegram' ? 'Kopyalandı' : 'Metni Kopyala'}</span>
                </button>
              </div>
            </div>
            <textarea
              id="caption-telegram"
              rows={6}
              value={telegramText}
              onChange={(e) => setTelegramText(e.target.value)}
              className={`w-full flex-1 p-3 text-xs leading-relaxed bg-slate-50 border rounded-lg text-slate-900 focus:bg-white focus:outline-none resize-y ${
                telegramOverLimit
                  ? 'border-red-400 focus:border-red-600'
                  : 'border-slate-200 focus:border-teal-600'
              }`}
            />
            {telegramOverLimit && (
              <p className="text-[11px] text-red-700">
                Telegram açıklaması en fazla {TELEGRAM_MAX_CAPTION_CHARS} karakter olabilir. Göndermeden önce metni kısaltın.
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="truncate max-w-[320px] font-mono-tabular" title={templates.utmUrls.telegram}>
              UTM: utm_source=telegram · rev.{item.revision}
            </span>
            <span
              className={`font-medium whitespace-nowrap ${
                existingSentTelegram
                  ? 'text-emerald-700'
                  : existingUnverifiedTelegram || !telegramEnvConfigured
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {existingSentTelegram
                ? `Telegram'a gönderildi${existingSentTelegram.messageId ? ` (#${existingSentTelegram.messageId})` : ''}`
                : existingUnverifiedTelegram
                  ? 'Sonuç doğrulanamadı (kanalı kontrol edin)'
                  : telegramEnvConfigured
                    ? 'Onaylı gönderime hazır'
                    : 'Ayarlardan Telegram değişkenlerini tanımlayın'}
            </span>
          </div>
        </article>

        {/* 2. INSTAGRAM CARD (Post 1080x1350 + Story 1080x1920) */}
        <article
          data-testid="platform-card-instagram"
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Instagram</h3>
              <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                {instagramView === 'post'
                  ? VISUAL_FORMAT_SPECS.instagram_post.aspectDescription
                  : VISUAL_FORMAT_SPECS.instagram_story.aspectDescription}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Instagram format seçimi"
                className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={instagramView === 'post'}
                  onClick={() => setInstagramView('post')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    instagramView === 'post'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Gönderi (4:5)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={instagramView === 'story'}
                  onClick={() => setInstagramView('story')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    instagramView === 'story'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Hikâye (9:16)
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  handleDownload(instagramView === 'post' ? 'instagram_post' : 'instagram_story')
                }
                disabled={!visuals || isGenerating}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {downloadedKey === (instagramView === 'post' ? 'instagram_post' : 'instagram_story') ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {instagramView === 'post' ? 'Gönderi PNG' : 'Hikâye PNG'}
                </span>
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-center min-h-[260px]">
            {activeIgVisual ? (
              <img
                src={activeIgVisual.dataUrl}
                alt={`${instagramView === 'post' ? 'Instagram gönderi' : 'Instagram hikâye'} görseli (${activeIgVisual.width}x${activeIgVisual.height})`}
                data-testid={
                  instagramView === 'post'
                    ? 'visual-img-instagram-post'
                    : 'visual-img-instagram-story'
                }
                data-width={activeIgVisual.width}
                data-height={activeIgVisual.height}
                className="max-h-[300px] w-auto rounded shadow-xs object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">Instagram görseli hazırlanıyor...</span>
            )}
          </div>

          {/* Explicit Instagram Story Link Sticker notice */}
          <div className="px-3.5 py-2.5 rounded-lg bg-teal-50/70 border border-teal-200/80 text-xs text-teal-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              <strong>Hikâye Bağlantı Etiketi (Link Sticker):</strong> Instagram tarayıcıdan bağlantıyı otomatik eklemez; UTM bağlantısını kopyalayıp hikâyeye manuel ekleyin.
            </span>
            <button
              type="button"
              onClick={() => void handleCopy('ig_link', templates.utmUrls.instagram)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-white border border-teal-300 text-teal-900 hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              {copiedKey === 'ig_link' ? (
                <Check className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Copy className="w-3 h-3" aria-hidden="true" />
              )}
              <span>{copiedKey === 'ig_link' ? 'Bağlantı Kopyalandı' : 'UTM Linki Kopyala'}</span>
            </button>
          </div>

          <div className="space-y-2 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="caption-instagram" className="text-xs font-medium text-slate-700">
                {instagramView === 'post'
                  ? 'Instagram Gönderi Açıklaması ve Etiketler'
                  : 'Instagram Hikâye Metni'}
              </label>
              <button
                type="button"
                onClick={() =>
                  void handleCopy(
                    instagramView === 'post' ? 'instagram_post' : 'instagram_story',
                    instagramView === 'post' ? instagramText : instagramStoryText,
                  )
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 transition-colors"
              >
                {copiedKey === (instagramView === 'post' ? 'instagram_post' : 'instagram_story') ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {copiedKey === (instagramView === 'post' ? 'instagram_post' : 'instagram_story')
                    ? 'Kopyalandı'
                    : 'Metni Kopyala'}
                </span>
              </button>
            </div>
            <textarea
              id="caption-instagram"
              rows={5}
              value={instagramView === 'post' ? instagramText : instagramStoryText}
              onChange={(e) => {
                if (instagramView === 'post') {
                  setInstagramText(e.target.value);
                } else {
                  setInstagramStoryText(e.target.value);
                }
              }}
              className="w-full flex-1 p-3 text-xs leading-relaxed bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 resize-y"
            />
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                handleDownload(instagramView === 'post' ? 'instagram_story' : 'instagram_post')
              }
              disabled={!visuals || isGenerating}
              className="text-slate-600 hover:text-slate-900 font-medium underline underline-offset-2 disabled:opacity-50"
            >
              {instagramView === 'post'
                ? 'Hikâye görselini de indir (1080×1920)'
                : 'Gönderi görselini de indir (1080×1350)'}
            </button>
            <a
              href="https://www.instagram.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-900 font-medium whitespace-nowrap"
            >
              <span>Instagram’ı Aç</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </article>

        {/* 3. X (TWITTER) CARD */}
        <article
          data-testid="platform-card-x"
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">X (Twitter)</h3>
              <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                {VISUAL_FORMAT_SPECS.x_post.aspectDescription} · Manuel görsel yükleme
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleDownload('x_post')}
              disabled={!visuals || isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {downloadedKey === 'x_post' ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{downloadedKey === 'x_post' ? 'İndirildi' : 'PNG İndir'}</span>
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-center min-h-[220px]">
            {visuals?.x_post ? (
              <img
                src={visuals.x_post.dataUrl}
                alt={`X yatay görseli (${visuals.x_post.width}x${visuals.x_post.height})`}
                data-testid="visual-img-x"
                data-width={visuals.x_post.width}
                data-height={visuals.x_post.height}
                className="max-h-[250px] w-auto rounded shadow-xs object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">X yatay görseli hazırlanıyor...</span>
            )}
          </div>

          <div className="space-y-2 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="caption-x" className="text-xs font-medium text-slate-700">
                X Gönderi Metni
              </label>
              <div className="flex items-center gap-3">
                <span
                  data-testid="x-char-count"
                  className={`text-xs font-mono-tabular font-medium ${
                    xOverLimit
                      ? 'text-red-700'
                      : xCharCount > 250
                        ? 'text-amber-700'
                        : 'text-slate-500'
                  }`}
                >
                  {xCharCount} / {X_MAX_CHARS}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy('x', xText)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 transition-colors"
                >
                  {copiedKey === 'x' ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedKey === 'x' ? 'Kopyalandı' : 'Metni Kopyala'}</span>
                </button>
              </div>
            </div>
            <textarea
              id="caption-x"
              rows={5}
              value={xText}
              onChange={(e) => setXText(e.target.value)}
              className={`w-full flex-1 p-3 text-xs leading-relaxed bg-slate-50 border rounded-lg text-slate-900 focus:bg-white focus:outline-none resize-y ${
                xOverLimit
                  ? 'border-red-400 focus:border-red-600'
                  : 'border-slate-200 focus:border-teal-600'
              }`}
            />
            {xOverLimit && (
              <p className="text-xs text-red-700">
                X gönderisi 280 karakter sınırını aşıyor. Lütfen metni kısaltın.
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Önce PNG’yi indirip X ekranında görsel olarak manuel ekleyin.</span>
            <a
              href={xIntentHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 font-medium whitespace-nowrap"
            >
              <span>X’te Paylaş</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </article>

        {/* 4. WHATSAPP CARD */}
        <article
          data-testid="platform-card-whatsapp"
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">WhatsApp</h3>
              <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                {VISUAL_FORMAT_SPECS.whatsapp.aspectDescription} · Manuel kanal / sohbet paylaşımı
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleDownload('whatsapp')}
              disabled={!visuals || isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {downloadedKey === 'whatsapp' ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{downloadedKey === 'whatsapp' ? 'İndirildi' : 'PNG İndir'}</span>
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-center min-h-[220px]">
            {visuals?.whatsapp ? (
              <img
                src={visuals.whatsapp.dataUrl}
                alt={`WhatsApp görseli (${visuals.whatsapp.width}x${visuals.whatsapp.height})`}
                data-testid="visual-img-whatsapp"
                data-width={visuals.whatsapp.width}
                data-height={visuals.whatsapp.height}
                className="max-h-[250px] w-auto rounded shadow-xs object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">WhatsApp görseli hazırlanıyor...</span>
            )}
          </div>

          <div className="space-y-2 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="caption-whatsapp" className="text-xs font-medium text-slate-700">
                WhatsApp Mesajı (Düzenlenebilir)
              </label>
              <button
                type="button"
                onClick={() => void handleCopy('whatsapp', whatsappText)}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 transition-colors"
              >
                {copiedKey === 'whatsapp' ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedKey === 'whatsapp' ? 'Kopyalandı' : 'Metni Kopyala'}</span>
              </button>
            </div>
            <textarea
              id="caption-whatsapp"
              rows={5}
              value={whatsappText}
              onChange={(e) => setWhatsappText(e.target.value)}
              className="w-full flex-1 p-3 text-xs leading-relaxed bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 resize-y"
            />
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Görseli indirip metni kopyalayarak kanalınızda manuel paylaşın.</span>
            <a
              href="https://web.whatsapp.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 font-medium whitespace-nowrap"
            >
              <span>WhatsApp Web’i Aç</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </article>
      </div>

      {/* Two-step Telegram Publish Confirmation Modal */}
      {telegramModalOpen && visuals?.telegram && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="telegram-confirm-title"
          data-testid="telegram-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3
                  id="telegram-confirm-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Telegram Kanalına Gönderimi Onayla
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Onayladığınızda görsel, açıklama ve inline bağlantı butonu seçili Telegram kanalında anında yayımlanır.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isSendingTelegram && setTelegramModalOpen(false)}
                disabled={isSendingTelegram}
                aria-label="Onay penceresini kapat"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {/* Target channel summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-slate-500 block">Hedef Telegram Kanalı</span>
                  <span
                    data-testid="telegram-confirm-channel"
                    className="text-sm font-semibold text-slate-900"
                  >
                    {isCheckingChannelForModal
                      ? 'Kanal bilgisi doğrulanıyor...'
                      : targetChannelDisplay}
                  </span>
                </div>
                <div className="text-right font-mono-tabular text-[11px] text-slate-500">
                  <div>İşlem Revizyonu: r{item.revision}</div>
                  <div>{telegramCharCount} / {TELEGRAM_MAX_CAPTION_CHARS} karakter</div>
                </div>
              </div>

              {!telegramEnvConfigured && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
                  Sunucu ortamında <strong>TELEGRAM_BOT_TOKEN</strong> veya{' '}
                  <strong>TELEGRAM_CHANNEL_ID</strong> eksik. Gönderim yapmadan önce ortam değişkenlerini tanımlayın.
                </div>
              )}

              {telegramForceResend && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                  <strong>Yeniden gönderim onayı:</strong> Bu içerik daha önce paylaşıldı. Yalnızca güncel sürümü kanalda tekrar duyurmak istiyorsanız onaylayın.
                </div>
              )}

              {existingUnverifiedTelegram && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                  <strong>Dikkat:</strong> Önceki gönderimin sonucu zaman aşımı nedeniyle doğrulanamamıştı. Onaylamadan önce Telegram kanalınızda gönderinin yayımlanmadığından emin olun.
                </div>
              )}

              {/* Preview grid: PNG thumbnail + full caption + inline button */}
              <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-4 items-start">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 flex flex-col items-center gap-1.5">
                  <img
                    src={visuals.telegram.dataUrl}
                    alt="Gönderilecek Telegram görseli önizlemesi"
                    className="w-full h-auto rounded object-contain"
                  />
                  <span className="text-[11px] font-mono-tabular text-slate-500">
                    {visuals.telegram.width}×{visuals.telegram.height} PNG
                  </span>
                </div>

                <div className="space-y-3 min-w-0">
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-slate-600">
                      Gönderilecek Açıklama
                    </span>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 whitespace-pre-wrap break-words max-h-56 overflow-y-auto leading-relaxed">
                      {telegramText.trim()}
                    </div>
                  </div>

                  <div className="rounded-lg border border-teal-200 bg-teal-50/60 px-3 py-2 text-xs text-teal-950">
                    <span className="font-semibold block">{telegramButtonLabel}</span>
                    <span className="font-mono-tabular text-[11px] text-teal-800 break-all">
                      {templates.utmUrls.telegram}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setTelegramModalOpen(false)}
                disabled={isSendingTelegram}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 transition-colors disabled:opacity-50"
              >
                İptal
              </button>
              <button
                type="button"
                data-testid="telegram-confirm-submit"
                onClick={() => void handleConfirmSendTelegram()}
                disabled={
                  isSendingTelegram ||
                  !telegramEnvConfigured ||
                  telegramOverLimit ||
                  !telegramText.trim()
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors disabled:opacity-50"
              >
                {isSendingTelegram ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {isSendingTelegram ? 'Telegram’a Gönderiliyor...' : 'Onayla ve Telegram’a Gönder'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
