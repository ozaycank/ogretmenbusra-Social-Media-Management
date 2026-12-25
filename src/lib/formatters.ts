import type { PlatformPublishStatus, WorkflowStatus } from '../types/content';

const trDateFormatter = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const trDateTimeFormatter = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatTurkishDate(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const time = Date.parse(isoString);
  if (Number.isNaN(time)) return '—';
  return trDateFormatter.format(new Date(time));
}

export function formatTurkishDateTime(isoString: string | null | undefined): string {
  if (!isoString) return 'Henüz yapılmadı';
  const time = Date.parse(isoString);
  if (Number.isNaN(time)) return '—';
  return trDateTimeFormatter.format(new Date(time));
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return 'Boyut bilinmiyor';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatMimeShortLabel(mimeType: string | null | undefined): string {
  if (!mimeType) return 'Dosya yok';
  const lower = mimeType.toLowerCase();
  if (lower.includes('pdf')) return 'PDF';
  if (lower.includes('wordprocessingml') || lower.includes('msword')) return 'DOCX';
  if (lower.includes('zip')) return 'ZIP';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'JPEG';
  if (lower.includes('png')) return 'PNG';
  if (lower.includes('webp')) return 'WEBP';
  return mimeType;
}

export function getWorkflowStatusLabel(status: WorkflowStatus): string {
  switch (status) {
    case 'archived':
      return 'Arşiv';
    case 'draft':
      return 'Taslak';
    case 'ready':
      return 'Hazır';
    case 'waiting_manual':
      return 'Manuel Paylaşım Bekliyor';
    case 'published':
      return 'Paylaşıldı';
    case 'error':
      return 'Hata';
  }
}

export function getPlatformStatusLabel(status: PlatformPublishStatus): string {
  switch (status) {
    case 'draft':
      return 'Taslak';
    case 'ready':
      return 'Hazır';
    case 'waiting_manual':
      return 'Manuel Paylaşım Bekliyor';
    case 'telegram_sent':
      return 'Telegram Gönderildi';
    case 'manual_completed':
      return 'Manuel Paylaşım Tamamlandı';
    case 'unverified':
      return 'Sonuç Doğrulanamadı';
    case 'error':
      return 'Hata';
  }
}

export function getSafeExternalHref(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
