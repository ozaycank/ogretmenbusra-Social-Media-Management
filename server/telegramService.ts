import type {
  ApiErrorPayload,
  TelegramConnectionTestResult,
  TelegramSendResponse,
} from '../src/types/content';
import { redactSecrets, sanitizeFileName } from './security';

export const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
export const TELEGRAM_MAX_CAPTION_CHARS = 1024;
export const TELEGRAM_MAX_PHOTO_BYTES = 10 * 1024 * 1024; // Official Bot API sendPhoto 10 MB limit
export const TELEGRAM_TEST_TIMEOUT_MS = 12000;
export const TELEGRAM_SEND_TIMEOUT_MS = 25000;

export interface TelegramEnv {
  botToken: string;
  channelId: string;
}

export type FetchLike = typeof fetch;

interface TelegramApiEnvelope<T> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
}

interface TelegramUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  username?: string;
}

interface TelegramChat {
  id: number;
  type: string;
  title?: string;
  username?: string;
}

interface TelegramChatMember {
  status: string;
  can_post_messages?: boolean;
}

interface TelegramMessageResult {
  message_id: number;
  date?: number;
  chat?: TelegramChat;
}

export interface TelegramSendPhotoInput {
  photoBuffer: Buffer;
  photoMimeType: string;
  photoFileName: string;
  caption: string;
  buttonText?: string | null;
  buttonUrl?: string | null;
  transactionId: string;
  forceResend?: boolean;
}

export interface TelegramTxTracker {
  inFlight: Set<string>;
  completed: Map<string, { messageId: string; sentAt: string; channelTitle: string | null }>;
}

export function createTelegramTxTracker(): TelegramTxTracker {
  return {
    inFlight: new Set<string>(),
    completed: new Map(),
  };
}

export const defaultTelegramTxTracker = createTelegramTxTracker();

export function getTelegramEnv(env: NodeJS.ProcessEnv = process.env): TelegramEnv {
  return {
    botToken: (env.TELEGRAM_BOT_TOKEN || '').trim(),
    channelId: (env.TELEGRAM_CHANNEL_ID || '').trim(),
  };
}

/**
 * Redacts Telegram bot token both standalone and embedded inside /bot<token>/ URLs.
 */
export function redactTelegramSecrets(input: string, env: TelegramEnv): string {
  const withoutBotPath = input.replace(/\/bot[^/\s]+/gi, '/bot[GİZLİ]');
  return redactSecrets(withoutBotPath, [
    env.botToken,
    process.env.SOCIAL_FEED_SECRET,
    process.env.TELEGRAM_BOT_TOKEN,
  ]);
}

/**
 * Checks PNG or JPEG binary magic bytes to prevent spoofed file uploads.
 */
export function detectSafeImageFormat(
  buffer: Buffer,
  declaredMime: string,
): { valid: true; mimeType: 'image/png' | 'image/jpeg'; ext: '.png' | '.jpg' } | { valid: false; reason: string } {
  if (!buffer || buffer.length < 12) {
    return { valid: false, reason: 'Görsel dosyası boş veya geçersiz.' };
  }

  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

  if (isPng) {
    return { valid: true, mimeType: 'image/png', ext: '.png' };
  }
  if (isJpeg) {
    return { valid: true, mimeType: 'image/jpeg', ext: '.jpg' };
  }

  return {
    valid: false,
    reason: `Desteklenmeyen görsel formatı (${declaredMime || 'bilinmiyor'}). Yalnızca geçerli PNG veya JPEG görseller gönderilebilir.`,
  };
}

/**
 * Validates optional inline URL button target: HTTPS only on ogretmenbusra.com.
 */
export function validateTelegramButtonUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'ogretmenbusra.com' && host !== 'www.ogretmenbusra.com') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function mapTelegramApiError(
  errorCode: number | undefined,
  description: string | undefined,
  env: TelegramEnv,
): { httpStatus: number; code: ApiErrorPayload['code']; message: string } {
  const safeDesc = redactTelegramSecrets(description || '', env);
  const lower = safeDesc.toLowerCase();

  if (errorCode === 401 || lower.includes('unauthorized')) {
    return {
      httpStatus: 401,
      code: 'UNAUTHORIZED',
      message:
        'Telegram Bot API yetkilendirmesi başarısız (401). TELEGRAM_BOT_TOKEN değerini BotFather üzerinden kontrol edin.',
    };
  }

  if (lower.includes('chat not found')) {
    return {
      httpStatus: 400,
      code: 'BAD_REQUEST',
      message:
        'Hedef Telegram kanalı bulunamadı (chat not found). TELEGRAM_CHANNEL_ID değerini (@kanal_adi veya -100... kimliği) ve botun kanala eklendiğini doğrulayın.',
    };
  }

  if (
    errorCode === 403 ||
    lower.includes('forbidden') ||
    lower.includes('not enough rights') ||
    lower.includes('have no rights')
  ) {
    return {
      httpStatus: 403,
      code: 'TELEGRAM_API_ERROR',
      message:
        'Botun hedef Telegram kanalında mesaj/fotoğraf paylaşma yetkisi yok. Kanal yöneticileri ayarından "Mesaj Gönder" (can_post_messages) iznini açın.',
    };
  }

  if (lower.includes('member list is inaccessible') || lower.includes('user not found')) {
    return {
      httpStatus: 403,
      code: 'TELEGRAM_API_ERROR',
      message:
        'Bot hedef kanalda yönetici olmadığı için kanal üye bilgisi doğrulanamadı. Botu kanala yönetici olarak ekleyin.',
    };
  }

  if (lower.includes('caption is too long')) {
    return {
      httpStatus: 400,
      code: 'BAD_REQUEST',
      message: `Telegram açıklaması en fazla ${TELEGRAM_MAX_CAPTION_CHARS} karakter olabilir.`,
    };
  }

  if (lower.includes('photo_invalid_dimensions') || lower.includes('file is too big')) {
    return {
      httpStatus: 400,
      code: 'FILE_TOO_LARGE',
      message:
        'Görsel boyutu veya oranları Telegram sendPhoto sınırlarını aşıyor. Görseli küçültüp yeniden deneyin.',
    };
  }

  if (errorCode === 429) {
    return {
      httpStatus: 429,
      code: 'TELEGRAM_API_ERROR',
      message: 'Telegram API hız sınırına ulaşıldı (429). Kısa bir süre bekleyip tekrar deneyin.',
    };
  }

  return {
    httpStatus: errorCode && errorCode >= 400 && errorCode < 600 ? errorCode : 502,
    code: 'TELEGRAM_API_ERROR',
    message: safeDesc
      ? `Telegram API hatası: ${safeDesc}`
      : 'Telegram Bot API beklenmeyen bir hata döndürdü.',
  };
}

async function callTelegramJsonMethod<T>(
  method: 'getMe' | 'getChat' | 'getChatMember',
  queryParams: Record<string, string | number>,
  env: TelegramEnv,
  fetchImpl: FetchLike,
  timeoutMs = TELEGRAM_TEST_TIMEOUT_MS,
): Promise<
  | { ok: true; result: T }
  | { ok: false; httpStatus: number; code: ApiErrorPayload['code']; message: string }
> {
  const url = new URL(`${TELEGRAM_API_ORIGIN}/bot${encodeURIComponent(env.botToken)}/${method}`);
  for (const [key, val] of Object.entries(queryParams)) {
    url.searchParams.set(key, String(val));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'OgretmenBusra-SocialCenter/1.0',
      },
      redirect: 'error',
      signal: controller.signal,
    });

    let payload: TelegramApiEnvelope<T>;
    try {
      payload = (await response.json()) as TelegramApiEnvelope<T>;
    } catch {
      return {
        ok: false,
        httpStatus: 502,
        code: 'INVALID_RESPONSE',
        message: 'Telegram API geçerli JSON yanıtı döndürmedi.',
      };
    }

    if (!response.ok || payload.ok !== true || payload.result === undefined) {
      const mapped = mapTelegramApiError(
        payload.error_code ?? response.status,
        payload.description,
        env,
      );
      return {
        ok: false,
        httpStatus: mapped.httpStatus,
        code: mapped.code,
        message: mapped.message,
      };
    }

    return { ok: true, result: payload.result };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      httpStatus: 502,
      code: 'NETWORK_ERROR',
      message: isAbort
        ? 'Telegram API bağlantı testi zaman aşımına uğradı.'
        : 'Telegram API sunucusuna bağlanılamadı. İnternet bağlantısını kontrol edin.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Strictly read-only Telegram connection and permission verification:
 * 1. getMe (verifies bot token & username)
 * 2. getChat (verifies target channel exists & is reachable)
 * 3. getChatMember (verifies bot is administrator/creator)
 * 4. can_post_messages (verifies posting permission)
 * NEVER publishes any message to the channel.
 */
export async function testTelegramConnection(
  env: TelegramEnv = getTelegramEnv(),
  fetchImpl: FetchLike = fetch,
): Promise<TelegramConnectionTestResult> {
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();
  const botConfigured = Boolean(env.botToken);
  const channelConfigured = Boolean(env.channelId);

  const steps: TelegramConnectionTestResult['steps'] = {
    getMe: 'skipped',
    getChat: 'skipped',
    getChatMember: 'skipped',
    canPostMessages: 'skipped',
  };

  if (!botConfigured || !channelConfigured) {
    const missingList: string[] = [];
    if (!botConfigured) missingList.push('TELEGRAM_BOT_TOKEN');
    if (!channelConfigured) missingList.push('TELEGRAM_CHANNEL_ID');

    return {
      ok: false,
      httpStatus: 503,
      code: 'CONFIG_MISSING',
      message: `Telegram bağlantı testi yapılamadı. Sunucu ortamında şu değişkenler eksik: ${missingList.join(', ')}.`,
      checkedAt,
      latencyMs: Date.now() - startedAt,
      botConfigured,
      channelConfigured,
      steps,
    };
  }

  // Step 1: getMe
  const meRes = await callTelegramJsonMethod<TelegramUser>('getMe', {}, env, fetchImpl);
  if (!meRes.ok) {
    steps.getMe = 'failed';
    return {
      ok: false,
      httpStatus: meRes.httpStatus,
      code: meRes.code,
      message: meRes.message,
      checkedAt,
      latencyMs: Date.now() - startedAt,
      botConfigured,
      channelConfigured,
      steps,
    };
  }
  steps.getMe = 'passed';

  const botInfo = {
    id: meRes.result.id,
    username: meRes.result.username || 'bot',
    firstName: meRes.result.first_name || 'Telegram Bot',
  };

  // Step 2: getChat
  const chatRes = await callTelegramJsonMethod<TelegramChat>(
    'getChat',
    { chat_id: env.channelId },
    env,
    fetchImpl,
  );
  if (!chatRes.ok) {
    steps.getChat = 'failed';
    return {
      ok: false,
      httpStatus: chatRes.httpStatus,
      code: chatRes.code,
      message: chatRes.message,
      checkedAt,
      latencyMs: Date.now() - startedAt,
      botConfigured,
      channelConfigured,
      bot: botInfo,
      steps,
    };
  }
  steps.getChat = 'passed';

  const channelInfo = {
    id: chatRes.result.id,
    title: chatRes.result.title || (chatRes.result.username ? `@${chatRes.result.username}` : 'Telegram Kanalı'),
    username: chatRes.result.username ? `@${chatRes.result.username}` : null,
    type: chatRes.result.type,
  };

  // Step 3: getChatMember (verify bot is admin in target channel)
  const memberRes = await callTelegramJsonMethod<TelegramChatMember>(
    'getChatMember',
    { chat_id: env.channelId, user_id: botInfo.id },
    env,
    fetchImpl,
  );
  if (!memberRes.ok) {
    steps.getChatMember = 'failed';
    return {
      ok: false,
      httpStatus: memberRes.httpStatus,
      code: memberRes.code,
      message: memberRes.message,
      checkedAt,
      latencyMs: Date.now() - startedAt,
      botConfigured,
      channelConfigured,
      bot: botInfo,
      channel: channelInfo,
      steps,
    };
  }

  const memberStatus = memberRes.result.status || 'unknown';
  const isCreator = memberStatus === 'creator';
  const isAdmin = isCreator || memberStatus === 'administrator';
  const canPostMessages = isCreator
    ? true
    : chatRes.result.type === 'channel'
      ? memberRes.result.can_post_messages === true
      : isAdmin;

  steps.getChatMember = isAdmin ? 'passed' : 'failed';
  steps.canPostMessages = isAdmin && canPostMessages ? 'passed' : 'failed';

  if (!isAdmin) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'TELEGRAM_API_ERROR',
      message: `Bot (@${botInfo.username}) "${channelInfo.title}" kanalında yönetici değil (mevcut durum: ${memberStatus}). Kanal ayarlarından botu yönetici yapın.`,
      checkedAt,
      latencyMs: Date.now() - startedAt,
      botConfigured,
      channelConfigured,
      bot: botInfo,
      channel: channelInfo,
      permissions: {
        memberStatus,
        isAdmin: false,
        canPostMessages: false,
      },
      steps,
    };
  }

  if (!canPostMessages) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'TELEGRAM_API_ERROR',
      message: `Bot (@${botInfo.username}) "${channelInfo.title}" kanalında yönetici ancak "Mesaj Gönder" (can_post_messages) yetkisi kapalı. Lütfen yetkiyi etkinleştirin.`,
      checkedAt,
      latencyMs: Date.now() - startedAt,
      botConfigured,
      channelConfigured,
      bot: botInfo,
      channel: channelInfo,
      permissions: {
        memberStatus,
        isAdmin: true,
        canPostMessages: false,
      },
      steps,
    };
  }

  return {
    ok: true,
    httpStatus: 200,
    message: `Telegram bağlantısı ve yönetici yetkileri doğrulandı (@${botInfo.username} → ${channelInfo.title}).`,
    checkedAt,
    latencyMs: Date.now() - startedAt,
    botConfigured,
    channelConfigured,
    bot: botInfo,
    channel: channelInfo,
    permissions: {
      memberStatus,
      isAdmin: true,
      canPostMessages: true,
    },
    steps,
  };
}

/**
 * Publishes a single photo post to the configured Telegram channel via official Bot API `sendPhoto`.
 * - Uses multipart/form-data with validated PNG/JPEG Blob.
 * - Never sets `allow_paid_broadcast` (zero paid Telegram Stars usage).
 * - Blocks concurrent double-clicks and duplicate transaction IDs unless explicitly confirmed (`forceResend`).
 * - On network timeout/ambiguous drop: NEVER auto-retries; returns `outcome: 'unverified'`.
 * - Treats post as successful ONLY when Telegram returns `{ ok: true, result: { message_id: number } }`.
 */
export async function sendTelegramPhotoPost(
  input: TelegramSendPhotoInput,
  env: TelegramEnv = getTelegramEnv(),
  fetchImpl: FetchLike = fetch,
  tracker: TelegramTxTracker = defaultTelegramTxTracker,
): Promise<TelegramSendResponse> {
  const sentAt = new Date().toISOString();
  const txId = (input.transactionId || '').trim();

  if (!txId || txId.length > 260) {
    return {
      ok: false,
      outcome: 'error',
      httpStatus: 400,
      code: 'BAD_REQUEST',
      message: 'Geçersiz işlem kimliği (transactionId).',
      transactionId: txId || 'unknown',
      sentAt,
    };
  }

  if (!env.botToken || !env.channelId) {
    const missing: string[] = [];
    if (!env.botToken) missing.push('TELEGRAM_BOT_TOKEN');
    if (!env.channelId) missing.push('TELEGRAM_CHANNEL_ID');
    return {
      ok: false,
      outcome: 'error',
      httpStatus: 503,
      code: 'CONFIG_MISSING',
      message: `Telegram gönderimi yapılamadı. Eksik sunucu ortam değişkeni: ${missing.join(', ')}.`,
      transactionId: txId,
      sentAt,
    };
  }

  // Block double-clicks / concurrent identical submissions
  if (tracker.inFlight.has(txId)) {
    return {
      ok: false,
      outcome: 'duplicate',
      httpStatus: 409,
      code: 'DUPLICATE_POST',
      message: 'Bu gönderi şu anda Telegram sunucusuna iletiliyor. Çift gönderim engellendi.',
      transactionId: txId,
      sentAt,
    };
  }

  // Block resending an already confirmed identical revision unless explicitly forced
  const existing = tracker.completed.get(txId);
  if (existing && !input.forceResend) {
    return {
      ok: false,
      outcome: 'duplicate',
      httpStatus: 409,
      code: 'DUPLICATE_POST',
      message: `Bu içerik revizyonu daha önce başarıyla gönderildi (message_id: ${existing.messageId}). Tekrar gönderim engellendi.`,
      transactionId: txId,
      sentAt: existing.sentAt,
      messageId: existing.messageId,
      channelTitle: existing.channelTitle,
    };
  }

  const caption = (input.caption || '').trim();
  if (!caption) {
    return {
      ok: false,
      outcome: 'error',
      httpStatus: 400,
      code: 'BAD_REQUEST',
      message: 'Telegram gönderi açıklaması boş olamaz.',
      transactionId: txId,
      sentAt,
    };
  }

  if (caption.length > TELEGRAM_MAX_CAPTION_CHARS) {
    return {
      ok: false,
      outcome: 'error',
      httpStatus: 400,
      code: 'BAD_REQUEST',
      message: `Telegram açıklaması en fazla ${TELEGRAM_MAX_CAPTION_CHARS} karakter olabilir (mevcut: ${caption.length}).`,
      transactionId: txId,
      sentAt,
    };
  }

  if (input.photoBuffer.length > TELEGRAM_MAX_PHOTO_BYTES) {
    return {
      ok: false,
      outcome: 'error',
      httpStatus: 413,
      code: 'FILE_TOO_LARGE',
      message: 'Görsel boyutu Telegram sendPhoto sınırı olan 10 MB değerini aşıyor.',
      transactionId: txId,
      sentAt,
    };
  }

  const imgCheck = detectSafeImageFormat(input.photoBuffer, input.photoMimeType);
  if (!imgCheck.valid) {
    return {
      ok: false,
      outcome: 'error',
      httpStatus: 415,
      code: 'UNSUPPORTED_MEDIA',
      message: imgCheck.reason,
      transactionId: txId,
      sentAt,
    };
  }

  const safeButtonUrl = validateTelegramButtonUrl(input.buttonUrl);
  const safeButtonText = (input.buttonText || '').trim().slice(0, 64);

  const safeBaseName = sanitizeFileName(input.photoFileName || `telegram-gorsel${imgCheck.ext}`);
  const finalFileName = safeBaseName.toLowerCase().endsWith(imgCheck.ext)
    ? safeBaseName
    : `${safeBaseName.replace(/\.[^.]+$/, '')}${imgCheck.ext}`;

  const formData = new FormData();
  formData.append('chat_id', env.channelId);
  formData.append(
    'photo',
    new Blob([new Uint8Array(input.photoBuffer)], { type: imgCheck.mimeType }),
    finalFileName,
  );
  formData.append('caption', caption);

  if (safeButtonUrl && safeButtonText) {
    formData.append(
      'reply_markup',
      JSON.stringify({
        inline_keyboard: [[{ text: safeButtonText, url: safeButtonUrl }]],
      }),
    );
  }
  // IMPORTANT: Explicitly NEVER attach `allow_paid_broadcast` (no paid Telegram Stars broadcasts).

  const endpoint = `${TELEGRAM_API_ORIGIN}/bot${encodeURIComponent(env.botToken)}/sendPhoto`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TELEGRAM_SEND_TIMEOUT_MS);

  tracker.inFlight.add(txId);
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      body: formData,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'OgretmenBusra-SocialCenter/1.0',
      },
      redirect: 'error',
      signal: controller.signal,
    });

    let payload: TelegramApiEnvelope<TelegramMessageResult>;
    try {
      payload = (await response.json()) as TelegramApiEnvelope<TelegramMessageResult>;
    } catch {
      return {
        ok: false,
        outcome: 'unverified',
        httpStatus: 502,
        code: 'OUTCOME_UNVERIFIED',
        message:
          'Sonuç doğrulanamadı: Telegram sunucusundan okunabilir yanıt alınamadı. Otomatik tekrar deneme yapılmadı; lütfen Telegram kanalınızı kontrol edin.',
        transactionId: txId,
        sentAt,
      };
    }

    if (!response.ok || payload.ok !== true || typeof payload.result?.message_id !== 'number') {
      const mapped = mapTelegramApiError(
        payload.error_code ?? response.status,
        payload.description,
        env,
      );
      return {
        ok: false,
        outcome: 'error',
        httpStatus: mapped.httpStatus,
        code: mapped.code,
        message: mapped.message,
        transactionId: txId,
        sentAt,
      };
    }

    const messageId = String(payload.result.message_id);
    const channelTitle =
      payload.result.chat?.title ||
      (payload.result.chat?.username ? `@${payload.result.chat.username}` : env.channelId);
    const channelUsername = payload.result.chat?.username
      ? `@${payload.result.chat.username}`
      : null;

    tracker.completed.set(txId, {
      messageId,
      sentAt,
      channelTitle,
    });

    return {
      ok: true,
      outcome: 'sent',
      httpStatus: 200,
      message: `Gönderi Telegram kanalına başarıyla yayımlandı (message_id: ${messageId}).`,
      transactionId: txId,
      sentAt,
      messageId,
      channelTitle,
      channelUsername,
    };
  } catch (err) {
    // CRITICAL: On timeout or dropped socket after sending, NEVER auto-retry.
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      outcome: 'unverified',
      httpStatus: 504,
      code: 'OUTCOME_UNVERIFIED',
      message: isAbort
        ? 'Sonuç doğrulanamadı: Telegram isteği zaman aşımına uğradı. Çift paylaşımı önlemek için otomatik tekrar deneme yapılmadı; lütfen Telegram kanalınızı kontrol edin.'
        : 'Sonuç doğrulanamadı: Telegram bağlantısı gönderim sırasında kesildi. Otomatik tekrar deneme yapılmadı; lütfen Telegram kanalınızı kontrol edin.',
      transactionId: txId,
      sentAt,
    };
  } finally {
    clearTimeout(timer);
    tracker.inFlight.delete(txId);
  }
}
