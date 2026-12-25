import type {
  PublishHistoryEntry,
  SocialPlatform,
  StoredContentItem,
} from '../types/content';

export const TELEGRAM_MAX_CAPTION_CHARS = 1024;
export const TELEGRAM_MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB official Bot API sendPhoto limit
export const TELEGRAM_PNG_COMPRESSION_THRESHOLD_BYTES = 9.5 * 1024 * 1024;

export interface PublishTxKeyInput {
  contentId: string;
  updatedAt: string;
  platform: SocialPlatform;
  revision: number;
}

/**
 * Deterministic publish transaction ID built from:
 * content id + content updatedAt + platform + revision.
 * Prevents accidental duplicate posts for the same revision while allowing
 * intentional publishing when the source content is updated.
 */
export function buildPublishTransactionId(input: PublishTxKeyInput): string {
  const safeId = (input.contentId || 'item').trim();
  const safeUpdated = (input.updatedAt || '0').trim();
  const safeRev = Number.isFinite(input.revision) && input.revision > 0 ? Math.floor(input.revision) : 1;
  return `${input.platform}::${safeId}::${safeUpdated}::r${safeRev}`;
}

export function findSentTelegramRecordForCurrentRevision(
  item: StoredContentItem,
  history: PublishHistoryEntry[],
): { messageId: string; timestamp: string; channelInfo: string | null; transactionId: string } | null {
  const currentTx = buildPublishTransactionId({
    contentId: item.id,
    updatedAt: item.updatedAt,
    platform: 'telegram',
    revision: item.revision,
  });

  if (
    item.platforms.telegram.status === 'telegram_sent' &&
    item.platforms.telegram.transactionId === currentTx &&
    item.platforms.telegram.messageId
  ) {
    return {
      messageId: item.platforms.telegram.messageId,
      timestamp: item.platforms.telegram.updatedAt || item.lastSyncedAt,
      channelInfo: item.platforms.telegram.channelTitle || null,
      transactionId: currentTx,
    };
  }

  const matched = history.find(
    (entry) =>
      entry.platform === 'telegram' &&
      entry.status === 'telegram_sent' &&
      entry.transactionId === currentTx &&
      Boolean(entry.messageId),
  );

  if (matched && matched.messageId) {
    return {
      messageId: matched.messageId,
      timestamp: matched.timestamp,
      channelInfo: matched.channelInfo || null,
      transactionId: currentTx,
    };
  }

  return null;
}

export function findUnverifiedTelegramRecordForCurrentRevision(
  item: StoredContentItem,
  history: PublishHistoryEntry[],
): PublishHistoryEntry | null {
  const currentTx = buildPublishTransactionId({
    contentId: item.id,
    updatedAt: item.updatedAt,
    platform: 'telegram',
    revision: item.revision,
  });

  const match = history.find(
    (entry) =>
      entry.platform === 'telegram' &&
      entry.status === 'unverified' &&
      entry.transactionId === currentTx,
  );
  return match || null;
}

export function getTelegramInlineButtonLabel(contentType: StoredContentItem['type']): string {
  return contentType === 'material'
    ? 'Ücretsiz İndir — ogretmenbusra.com'
    : 'Haberin Detayları — ogretmenbusra.com';
}

export interface PreparedTelegramPhoto {
  ok: true;
  blob: Blob;
  fileName: string;
  mimeType: 'image/png' | 'image/jpeg';
  compressedToJpeg: boolean;
  sizeBytes: number;
}

export interface PreparedTelegramPhotoError {
  ok: false;
  message: string;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Geçersiz görsel verisi.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function loadImgFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Görsel sıkıştırma için okunamadı.'));
    img.src = dataUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas görsel dışa aktarımı başarısız.'));
      },
      mime,
      quality,
    );
  });
}

/**
 * Converts a Canvas PNG data URL into a Blob suitable for Telegram Bot API `sendPhoto`.
 * If the PNG exceeds 9.5 MB (near Telegram's 10 MB ceiling), locally re-encodes to JPEG
 * via HTML Canvas. Stops cleanly with a Turkish error if still above 10 MB.
 */
export async function prepareTelegramPhotoBlob(
  dataUrl: string,
  originalFileName: string,
): Promise<PreparedTelegramPhoto | PreparedTelegramPhotoError> {
  try {
    const pngBlob = dataUrlToBlob(dataUrl);
    if (pngBlob.size <= TELEGRAM_PNG_COMPRESSION_THRESHOLD_BYTES) {
      return {
        ok: true,
        blob: pngBlob,
        fileName: originalFileName.toLowerCase().endsWith('.png')
          ? originalFileName
          : `${originalFileName}.png`,
        mimeType: 'image/png',
        compressedToJpeg: false,
        sizeBytes: pngBlob.size,
      };
    }

    // Locally compress via Canvas to JPEG if PNG is near/over 10 MB limit
    const img = await loadImgFromDataUrl(dataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 1080;
    canvas.height = img.naturalHeight || 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        ok: false,
        message: 'Görsel sıkıştırma için Canvas bağlamı oluşturulamadı.',
      };
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.9, 0.8, 0.7]) {
      const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
      if (jpegBlob.size <= TELEGRAM_MAX_PHOTO_BYTES) {
        const jpgName = originalFileName.replace(/\.png$/i, '.jpg');
        return {
          ok: true,
          blob: jpegBlob,
          fileName: jpgName.toLowerCase().endsWith('.jpg') ? jpgName : `${jpgName}.jpg`,
          mimeType: 'image/jpeg',
          compressedToJpeg: true,
          sizeBytes: jpegBlob.size,
        };
      }
    }

    return {
      ok: false,
      message:
        'Görsel sıkıştırıldıktan sonra bile Telegram sendPhoto 10 MB sınırını aşıyor. Gönderim durduruldu.',
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Telegram görseli gönderim için hazırlanamadı.',
    };
  }
}
