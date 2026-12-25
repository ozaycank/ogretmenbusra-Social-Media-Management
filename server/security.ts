export const ALLOWED_ASSET_HOSTS = [
  'r2.ogretmenbusra.com',
  'ogretmenbusra.com',
  'www.ogretmenbusra.com',
] as const;

export const MAX_ASSET_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_OG_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_REDIRECTS = 3;

export const ALLOWED_ASSET_MIME_TYPES = new Set<string>([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip',
  'application/x-zip-compressed',
  'multipart/x-zip',
]);

export const ALLOWED_ASSET_EXTENSIONS = new Set<string>([
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.docx',
  '.zip',
]);

export const ALLOWED_OG_IMAGE_MIME_TYPES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export interface UrlValidationResult {
  valid: boolean;
  url?: URL;
  reason?: string;
  code?: 'BAD_REQUEST' | 'FORBIDDEN_HOST';
}

export function validateAllowedAssetUrl(rawUrl: string): UrlValidationResult {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return {
      valid: false,
      code: 'BAD_REQUEST',
      reason: 'Dosya adresi (url) boş olamaz.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return {
      valid: false,
      code: 'BAD_REQUEST',
      reason: 'Geçersiz dosya URL biçimi.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      code: 'FORBIDDEN_HOST',
      reason: 'Güvenlik kuralı gereği yalnızca HTTPS bağlantıları kabul edilir.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      code: 'FORBIDDEN_HOST',
      reason: 'URL içinde kimlik bilgisi kullanılamaz.',
    };
  }

  if (parsed.port && parsed.port !== '443') {
    return {
      valid: false,
      code: 'FORBIDDEN_HOST',
      reason: 'Standart dışı HTTPS bağlantı noktalarına izin verilmez.',
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  const isAllowed = (ALLOWED_ASSET_HOSTS as readonly string[]).includes(hostname);
  if (!isAllowed) {
    return {
      valid: false,
      code: 'FORBIDDEN_HOST',
      reason: `İzin verilmeyen kaynak sunucu: ${hostname}. Yalnızca r2.ogretmenbusra.com ve ogretmenbusra.com kabul edilir.`,
    };
  }

  return { valid: true, url: parsed };
}

export function validateRedirectTarget(
  currentUrl: URL,
  locationHeader: string | null,
): UrlValidationResult {
  if (!locationHeader || !locationHeader.trim()) {
    return {
      valid: false,
      code: 'FORBIDDEN_HOST',
      reason: 'Yönlendirme hedefi (Location) eksik.',
    };
  }

  let resolved: string;
  try {
    resolved = new URL(locationHeader.trim(), currentUrl).toString();
  } catch {
    return {
      valid: false,
      code: 'BAD_REQUEST',
      reason: 'Yönlendirme adresi çözümlenemedi.',
    };
  }

  return validateAllowedAssetUrl(resolved);
}

export function normalizeMimeType(rawHeader: string | null): string {
  if (!rawHeader) return '';
  return rawHeader.split(';')[0].trim().toLowerCase();
}

export function getUrlExtension(url: URL): string {
  const pathname = url.pathname.toLowerCase();
  const lastDot = pathname.lastIndexOf('.');
  if (lastDot === -1) return '';
  return pathname.slice(lastDot);
}

export function isAllowedAssetMime(mimeHeader: string | null, url: URL): boolean {
  const mime = normalizeMimeType(mimeHeader);
  if (ALLOWED_ASSET_MIME_TYPES.has(mime)) {
    return true;
  }

  if (mime === 'application/octet-stream' || mime === '') {
    const ext = getUrlExtension(url);
    return ALLOWED_ASSET_EXTENSIONS.has(ext);
  }

  return false;
}

export function isAllowedOgMime(mimeHeader: string | null): boolean {
  const mime = normalizeMimeType(mimeHeader);
  return ALLOWED_OG_IMAGE_MIME_TYPES.has(mime);
}

export function validateOgParams(
  type: unknown,
  slug: unknown,
): { valid: true; type: 'material' | 'news'; slug: string } | { valid: false; reason: string } {
  if (type !== 'material' && type !== 'news') {
    return {
      valid: false,
      reason: 'OG görsel türü yalnızca "material" veya "news" olabilir.',
    };
  }

  if (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,180}$/i.test(slug.trim())) {
    return {
      valid: false,
      reason: 'Geçersiz içerik slug değeri.',
    };
  }

  return {
    valid: true,
    type,
    slug: slug.trim(),
  };
}

export function sanitizeFileName(rawName: string): string {
  const cleaned = rawName
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/[\r\n\t]/g, '')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 140) : 'dosya';
}

export function redactSecrets(input: string, secrets: Array<string | undefined>): string {
  let output = input;
  for (const secret of secrets) {
    if (secret && secret.trim().length > 0) {
      output = output.split(secret).join('[GİZLİ]');
      output = output.split(encodeURIComponent(secret)).join('[GİZLİ]');
    }
  }
  return output;
}

export function validateFeedEndpointUrl(rawUrl: string): UrlValidationResult {
  if (!rawUrl || !rawUrl.trim()) {
    return {
      valid: false,
      code: 'BAD_REQUEST',
      reason: 'SITE_FEED_URL tanımlı değil.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return {
      valid: false,
      code: 'BAD_REQUEST',
      reason: 'SITE_FEED_URL geçerli bir URL değil.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      code: 'FORBIDDEN_HOST',
      reason: 'SITE_FEED_URL yalnızca HTTPS protokolü kullanmalıdır.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'ogretmenbusra.com' && host !== 'www.ogretmenbusra.com') {
    return {
      valid: false,
      code: 'FORBIDDEN_HOST',
      reason: `SITE_FEED_URL yalnızca ogretmenbusra.com alan adına yönlenmelidir (bulunan: ${host}).`,
    };
  }

  return { valid: true, url: parsed };
}

export function isHostedPreviewEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.APP_URL?.trim() || env.K_SERVICE?.trim());
}

/**
 * Resolves the Express server bind host safely per runtime environment:
 * - AI Studio Build Preview (APP_URL / K_SERVICE set): always binds to 0.0.0.0
 *   so the preview proxy can reach port 3000 even if HOST is empty or 127.0.0.1.
 * - Local Windows / desktop machine: HOST is optional and defaults strictly to 127.0.0.1.
 */
export function resolveBindHost(env: NodeJS.ProcessEnv = process.env): string {
  if (isHostedPreviewEnvironment(env)) {
    const requested = env.HOST?.trim();
    return requested === '::' ? '::' : '0.0.0.0';
  }

  const requested = env.HOST?.trim();
  if (!requested) {
    return '127.0.0.1';
  }

  if (requested === '127.0.0.1' || requested === 'localhost' || requested === '::1') {
    return requested;
  }

  return '127.0.0.1';
}

