import type { Request, Response } from 'express';
import { Readable } from 'node:stream';
import {
  isAllowedAssetMime,
  isAllowedOgMime,
  MAX_ASSET_BYTES,
  MAX_OG_IMAGE_BYTES,
  MAX_REDIRECTS,
  normalizeMimeType,
  redactSecrets,
  sanitizeFileName,
  validateAllowedAssetUrl,
  validateOgParams,
  validateRedirectTarget,
} from './security';

const ASSET_TIMEOUT_MS = 20000;

async function fetchWithValidatedRedirects(
  initialUrl: URL,
  method: 'GET' | 'HEAD',
): Promise<
  | { ok: true; response: globalThis.Response; finalUrl: URL }
  | { ok: false; status: number; code: string; message: string }
> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ASSET_TIMEOUT_MS);

    try {
      const response = await fetch(currentUrl.toString(), {
        method,
        redirect: 'manual',
        headers: {
          'User-Agent': 'OgretmenBusra-SocialCenter/1.0',
        },
        signal: controller.signal,
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        if (hop === MAX_REDIRECTS) {
          return {
            ok: false,
            status: 502,
            code: 'FORBIDDEN_HOST',
            message: 'Çok fazla yönlendirme tespit edildi.',
          };
        }
        const location = response.headers.get('location');
        const nextCheck = validateRedirectTarget(currentUrl, location);
        if (!nextCheck.valid || !nextCheck.url) {
          return {
            ok: false,
            status: 403,
            code: 'FORBIDDEN_HOST',
            message:
              nextCheck.reason ||
              'Yönlendirme izin verilmeyen bir adrese gittiği için engellendi.',
          };
        }
        currentUrl = nextCheck.url;
        continue;
      }

      return { ok: true, response, finalUrl: currentUrl };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: 502,
        code: 'NETWORK_ERROR',
        message: isAbort
          ? 'Dosya sunucusu zaman aşımına uğradı.'
          : 'Dosya sunucusuna erişilemedi. Yedek olarak yerel dosya yükleyebilirsiniz.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    status: 502,
    code: 'FORBIDDEN_HOST',
    message: 'Yönlendirme doğrulanamadı.',
  };
}

export async function handleAssetInspect(req: Request, res: Response): Promise<void> {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const check = validateAllowedAssetUrl(rawUrl);

  if (!check.valid || !check.url) {
    res.status(check.code === 'FORBIDDEN_HOST' ? 403 : 400).json({
      ok: false,
      code: check.code || 'BAD_REQUEST',
      message: check.reason || 'Geçersiz dosya adresi.',
    });
    return;
  }

  const fetched = await fetchWithValidatedRedirects(check.url, 'HEAD');
  if (!fetched.ok) {
    res.status(fetched.status).json({
      ok: false,
      code: fetched.code,
      message: fetched.message,
    });
    return;
  }

  const { response, finalUrl } = fetched;
  if (!response.ok) {
    res.status(response.status === 404 ? 404 : 502).json({
      ok: false,
      code: 'UPSTREAM_ERROR',
      message: `Dosya kaynağı HTTP ${response.status} döndürdü.`,
    });
    return;
  }

  const mimeHeader = response.headers.get('content-type');
  if (!isAllowedAssetMime(mimeHeader, finalUrl)) {
    res.status(415).json({
      ok: false,
      code: 'UNSUPPORTED_MEDIA',
      message: `Desteklenmeyen veya izin verilmeyen dosya türü: ${normalizeMimeType(mimeHeader) || 'bilinmiyor'}`,
    });
    return;
  }

  const contentLengthRaw = response.headers.get('content-length');
  const contentLength = contentLengthRaw ? Number(contentLengthRaw) : null;
  if (contentLength !== null && Number.isFinite(contentLength) && contentLength > MAX_ASSET_BYTES) {
    res.status(413).json({
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: 'Dosya boyutu 25 MB güvenlik sınırını aşıyor.',
    });
    return;
  }

  const rawFileName = finalUrl.pathname.split('/').pop() || 'dosya';
  res.json({
    ok: true,
    url: finalUrl.toString(),
    host: finalUrl.hostname,
    mimeType: normalizeMimeType(mimeHeader) || 'application/octet-stream',
    contentLength: contentLength !== null && Number.isFinite(contentLength) ? contentLength : null,
    fileName: sanitizeFileName(decodeURIComponent(rawFileName)),
  });
}

export async function handleAssetProxy(req: Request, res: Response): Promise<void> {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const downloadMode = req.query.download === '1' || req.query.download === 'true';
  const requestedName =
    typeof req.query.fileName === 'string' && req.query.fileName.trim()
      ? sanitizeFileName(req.query.fileName)
      : '';

  const check = validateAllowedAssetUrl(rawUrl);
  if (!check.valid || !check.url) {
    res.status(check.code === 'FORBIDDEN_HOST' ? 403 : 400).json({
      ok: false,
      code: check.code || 'BAD_REQUEST',
      httpStatus: check.code === 'FORBIDDEN_HOST' ? 403 : 400,
      message: check.reason || 'Geçersiz dosya adresi.',
    });
    return;
  }

  const fetched = await fetchWithValidatedRedirects(check.url, 'GET');
  if (!fetched.ok) {
    res.status(fetched.status).json({
      ok: false,
      code: fetched.code,
      httpStatus: fetched.status,
      message: fetched.message,
    });
    return;
  }

  const { response, finalUrl } = fetched;
  if (!response.ok || !response.body) {
    res.status(response.status === 404 ? 404 : 502).json({
      ok: false,
      code: 'UPSTREAM_ERROR',
      httpStatus: response.status,
      message: `Dosya indirilemedi (HTTP ${response.status}).`,
    });
    return;
  }

  const mimeHeader = response.headers.get('content-type');
  if (!isAllowedAssetMime(mimeHeader, finalUrl)) {
    res.status(415).json({
      ok: false,
      code: 'UNSUPPORTED_MEDIA',
      httpStatus: 415,
      message: `İzin verilmeyen MIME türü: ${normalizeMimeType(mimeHeader) || 'bilinmiyor'}`,
    });
    return;
  }

  const contentLengthRaw = response.headers.get('content-length');
  const contentLength = contentLengthRaw ? Number(contentLengthRaw) : null;
  if (contentLength !== null && Number.isFinite(contentLength) && contentLength > MAX_ASSET_BYTES) {
    res.status(413).json({
      ok: false,
      code: 'FILE_TOO_LARGE',
      httpStatus: 413,
      message: 'Dosya boyutu 25 MB güvenlik sınırını aşıyor.',
    });
    return;
  }

  const safeMime = normalizeMimeType(mimeHeader) || 'application/octet-stream';
  const fallbackName = sanitizeFileName(
    decodeURIComponent(finalUrl.pathname.split('/').pop() || 'dosya'),
  );
  const fileName = requestedName || fallbackName;
  const disposition = downloadMode ? 'attachment' : 'inline';

  res.setHeader('Content-Type', safeMime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${fileName.replace(/"/g, '')}"`,
  );
  if (contentLength !== null && Number.isFinite(contentLength)) {
    res.setHeader('Content-Length', String(contentLength));
  }

  let transferred = 0;
  const nodeStream = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);

  nodeStream.on('data', (chunk: Buffer) => {
    transferred += chunk.length;
    if (transferred > MAX_ASSET_BYTES) {
      nodeStream.destroy(new Error('FILE_TOO_LARGE'));
    }
  });

  nodeStream.on('error', (err) => {
    const safeMsg = redactSecrets(err.message, [
      process.env.SOCIAL_FEED_SECRET,
      process.env.TELEGRAM_BOT_TOKEN,
    ]);
    if (!res.headersSent) {
      res.status(safeMsg === 'FILE_TOO_LARGE' ? 413 : 502).json({
        ok: false,
        code: safeMsg === 'FILE_TOO_LARGE' ? 'FILE_TOO_LARGE' : 'NETWORK_ERROR',
        httpStatus: safeMsg === 'FILE_TOO_LARGE' ? 413 : 502,
        message:
          safeMsg === 'FILE_TOO_LARGE'
            ? 'Dosya akışı 25 MB sınırını aştığı için kesildi.'
            : 'Dosya aktarımı sırasında bağlantı kesildi.',
      });
    } else {
      res.end();
    }
  });

  nodeStream.pipe(res);
}

export async function handleOgProxy(req: Request, res: Response): Promise<void> {
  const validated = validateOgParams(req.query.type, req.query.slug);
  if (!validated.valid) {
    res.status(400).json({
      ok: false,
      code: 'BAD_REQUEST',
      httpStatus: 400,
      message: validated.reason,
    });
    return;
  }

  const ogUrl = new URL('https://ogretmenbusra.com/api/og');
  ogUrl.searchParams.set('type', validated.type);
  ogUrl.searchParams.set('slug', validated.slug);

  const fetched = await fetchWithValidatedRedirects(ogUrl, 'GET');
  if (!fetched.ok) {
    res.status(fetched.status).json({
      ok: false,
      code: fetched.code,
      httpStatus: fetched.status,
      message: fetched.message,
    });
    return;
  }

  const { response } = fetched;
  if (!response.ok || !response.body) {
    res.status(response.status === 404 ? 404 : 502).json({
      ok: false,
      code: 'UPSTREAM_ERROR',
      httpStatus: response.status,
      message: `OG görsel servisi HTTP ${response.status} döndürdü.`,
    });
    return;
  }

  const mimeHeader = response.headers.get('content-type');
  if (!isAllowedOgMime(mimeHeader)) {
    res.status(415).json({
      ok: false,
      code: 'UNSUPPORTED_MEDIA',
      httpStatus: 415,
      message: 'OG servisi geçerli bir görsel (PNG/JPEG/WEBP) döndürmedi.',
    });
    return;
  }

  const contentLengthRaw = response.headers.get('content-length');
  const contentLength = contentLengthRaw ? Number(contentLengthRaw) : null;
  if (
    contentLength !== null &&
    Number.isFinite(contentLength) &&
    contentLength > MAX_OG_IMAGE_BYTES
  ) {
    res.status(413).json({
      ok: false,
      code: 'FILE_TOO_LARGE',
      httpStatus: 413,
      message: 'OG görseli boyut sınırını aşıyor.',
    });
    return;
  }

  res.setHeader('Content-Type', normalizeMimeType(mimeHeader) || 'image/png');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=600');

  const nodeStream = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
  nodeStream.on('error', () => {
    if (!res.headersSent) {
      res.status(502).end();
    } else {
      res.end();
    }
  });
  nodeStream.pipe(res);
}
