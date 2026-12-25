import dotenv from 'dotenv';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  handleAssetInspect,
  handleAssetProxy,
  handleOgProxy,
} from './server/assetProxy';
import {
  fetchFeedWithPagination,
  getFeedEnv,
  testFeedConnection,
  validateFeedQueryInput,
} from './server/feedService';
import { ALLOWED_ASSET_HOSTS, redactSecrets, resolveBindHost } from './server/security';
import {
  getTelegramEnv,
  sendTelegramPhotoPost,
  TELEGRAM_MAX_PHOTO_BYTES,
  testTelegramConnection,
} from './server/telegramService';
import type { ServerConfigStatus } from './src/types/content';

// Load local secrets first (.env.local takes precedence over .env)
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const PORT = Number(process.env.PORT || 3000);
const BIND_HOST = resolveBindHost(process.env);
const MAX_MULTIPART_BODY_BYTES = TELEGRAM_MAX_PHOTO_BYTES + 512 * 1024; // 10.5 MB total multipart ceiling

function readBoundedRequestBody(
  req: express.Request,
  maxBytes: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(new Error('BODY_TOO_LARGE'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers for local panel
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Read-only server configuration status (NEVER exposes secret values)
  app.get('/api/config/status', (_req, res) => {
    const feedEnv = getFeedEnv();
    let feedHost = 'ogretmenbusra.com';
    try {
      feedHost = new URL(feedEnv.siteFeedUrl).hostname;
    } catch {
      feedHost = 'geçersiz-url';
    }

    const payload: ServerConfigStatus = {
      feedUrlConfigured: Boolean(feedEnv.siteFeedUrl),
      feedHost,
      feedSecretConfigured: Boolean(feedEnv.socialFeedSecret),
      telegramBotConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      telegramChannelConfigured: Boolean(process.env.TELEGRAM_CHANNEL_ID?.trim()),
      bindHost: BIND_HOST,
      port: PORT,
      allowedAssetHosts: [...ALLOWED_ASSET_HOSTS],
    };

    res.json(payload);
  });

  // Live API connection verification endpoint
  app.get('/api/feed/test', async (_req, res) => {
    const result = await testFeedConnection(getFeedEnv());
    res.status(result.ok ? 200 : result.httpStatus).json(result);
  });

  // Backend feed proxy (supports type, limit, since, cursor, fetchAll)
  app.get('/api/feed', async (req, res) => {
    const validated = validateFeedQueryInput({
      type: req.query.type,
      limit: req.query.limit,
      since: req.query.since,
      cursor: req.query.cursor,
      fetchAll: req.query.fetchAll,
    });

    if (!validated.ok) {
      res.status(validated.error.httpStatus).json(validated.error);
      return;
    }

    const result = await fetchFeedWithPagination(validated.params, getFeedEnv());
    if (!result.ok) {
      res.status(result.httpStatus).json(result);
      return;
    }

    res.json(result);
  });

  // Secure allowlisted asset proxy, metadata inspector, and OG image fallback
  app.get('/api/assets/inspect', handleAssetInspect);
  app.get('/api/assets/proxy', handleAssetProxy);
  app.get('/api/assets/og', handleOgProxy);

  // Read-only Telegram Bot API connection & admin permission test (NEVER publishes a message)
  app.get('/api/telegram/test', async (_req, res) => {
    const result = await testTelegramConnection(getTelegramEnv());
    res.status(result.ok ? 200 : result.httpStatus).json(result);
  });

  // Explicit user-confirmed Telegram sendPhoto publisher (accepts multipart/form-data Blob)
  app.post('/api/telegram/send', async (req, res) => {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      res.status(400).json({
        ok: false,
        outcome: 'error',
        httpStatus: 400,
        code: 'BAD_REQUEST',
        message: 'Telegram görsel gönderimi multipart/form-data biçiminde gönderilmelidir.',
        transactionId: 'invalid',
        sentAt: new Date().toISOString(),
      });
      return;
    }

    let rawBody: Buffer;
    try {
      rawBody = await readBoundedRequestBody(req, MAX_MULTIPART_BODY_BYTES);
    } catch (err) {
      const tooLarge = err instanceof Error && err.message === 'BODY_TOO_LARGE';
      res.status(tooLarge ? 413 : 400).json({
        ok: false,
        outcome: 'error',
        httpStatus: tooLarge ? 413 : 400,
        code: tooLarge ? 'FILE_TOO_LARGE' : 'BAD_REQUEST',
        message: tooLarge
          ? 'Yüklenen görsel Telegram 10 MB dosya sınırını aşıyor.'
          : 'İstek gövdesi okunamadı.',
        transactionId: 'invalid',
        sentAt: new Date().toISOString(),
      });
      return;
    }

    let parsedForm: FormData;
    try {
      parsedForm = await new Response(new Uint8Array(rawBody), {
        headers: { 'content-type': contentType },
      }).formData();
    } catch {
      res.status(400).json({
        ok: false,
        outcome: 'error',
        httpStatus: 400,
        code: 'BAD_REQUEST',
        message: 'Multipart form verisi çözümlenemedi.',
        transactionId: 'invalid',
        sentAt: new Date().toISOString(),
      });
      return;
    }

    const photoEntry = parsedForm.get('photo');
    if (!(photoEntry instanceof Blob)) {
      res.status(400).json({
        ok: false,
        outcome: 'error',
        httpStatus: 400,
        code: 'BAD_REQUEST',
        message: 'Gönderilecek Telegram görsel dosyası eksik.',
        transactionId: String(parsedForm.get('transactionId') || 'invalid'),
        sentAt: new Date().toISOString(),
      });
      return;
    }

    const photoBuffer = Buffer.from(await photoEntry.arrayBuffer());
    const photoFileName =
      typeof (photoEntry as File).name === 'string' && (photoEntry as File).name
        ? (photoEntry as File).name
        : 'telegram-gorsel.png';

    const caption = String(parsedForm.get('caption') || '');
    const buttonText = parsedForm.get('buttonText') ? String(parsedForm.get('buttonText')) : null;
    const buttonUrl = parsedForm.get('buttonUrl') ? String(parsedForm.get('buttonUrl')) : null;
    const transactionId = String(parsedForm.get('transactionId') || '');
    const forceResend = String(parsedForm.get('forceResend') || '') === 'true';

    const result = await sendTelegramPhotoPost(
      {
        photoBuffer,
        photoMimeType: photoEntry.type || 'image/png',
        photoFileName,
        caption,
        buttonText,
        buttonUrl,
        transactionId,
        forceResend,
      },
      getTelegramEnv(),
    );

    res.status(result.ok ? 200 : result.httpStatus).json(result);
  });

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({
      ok: false,
      code: 'BAD_REQUEST',
      httpStatus: 404,
      message: 'İstenen yerel API uç noktası bulunamadı.',
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, BIND_HOST, () => {
    const displayHost = BIND_HOST === '0.0.0.0' ? '127.0.0.1' : BIND_HOST;
    console.log(
      `[ÖğretmenBüşra Sosyal Medya Merkezi] Sunucu çalışıyor: http://${displayHost}:${PORT} (bind: ${BIND_HOST})`,
    );
  });
}

startServer().catch((err) => {
  const safeMsg = redactSecrets(err instanceof Error ? err.message : String(err), [
    process.env.SOCIAL_FEED_SECRET,
    process.env.TELEGRAM_BOT_TOKEN,
  ]);
  console.error('[Sunucu Başlatma Hatası]', safeMsg);
  process.exit(1);
});
