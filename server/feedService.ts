import type {
  ApiErrorPayload,
  ConnectionTestResult,
  FeedFilterType,
  FeedItem,
  FeedMeta,
  FeedResponse,
  FeedSyncApiSuccess,
} from '../src/types/content';
import { redactSecrets, validateFeedEndpointUrl } from './security';

export const DEFAULT_SITE_FEED_URL = 'https://ogretmenbusra.com/api/social/feed';
export const MAX_SYNC_PAGES = 50;
export const FEED_FETCH_TIMEOUT_MS = 15000;

export interface FeedQueryParams {
  type: FeedFilterType;
  limit: number;
  since?: string | null;
  cursor?: string | null;
  fetchAll?: boolean;
}

export interface FeedServiceEnv {
  siteFeedUrl: string;
  socialFeedSecret: string;
}

export type FetchLike = typeof fetch;

export function getFeedEnv(env: NodeJS.ProcessEnv = process.env): FeedServiceEnv {
  return {
    siteFeedUrl: (env.SITE_FEED_URL || DEFAULT_SITE_FEED_URL).trim(),
    socialFeedSecret: (env.SOCIAL_FEED_SECRET || '').trim(),
  };
}

export function mapUpstreamHttpError(status: number, detail?: string): ApiErrorPayload {
  switch (status) {
    case 503:
      return {
        ok: false,
        code: 'SERVICE_UNAVAILABLE',
        httpStatus: 503,
        message:
          'Site API servisi şu anda kullanılamıyor (503). Web sitesi sunucusunda SOCIAL_FEED_SECRET tanımlı olmayabilir.',
        details: detail,
      };
    case 401:
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        httpStatus: 401,
        message:
          'Yetkilendirme başarısız (401). SOCIAL_FEED_SECRET anahtarı web sitesi API anahtarı ile eşleşmiyor.',
        details: detail,
      };
    case 400:
      return {
        ok: false,
        code: 'BAD_REQUEST',
        httpStatus: 400,
        message:
          'API sorgu parametreleri geçersiz (400). Tür, limit, tarih (since) veya imleç (cursor) değerlerini kontrol edin.',
        details: detail,
      };
    case 500:
      return {
        ok: false,
        code: 'UPSTREAM_ERROR',
        httpStatus: 500,
        message:
          'ogretmenbusra.com API sunucusunda veri hatası oluştu (500). Lütfen daha sonra tekrar deneyin.',
        details: detail,
      };
    default:
      return {
        ok: false,
        code: 'UPSTREAM_ERROR',
        httpStatus: status >= 400 ? status : 502,
        message: `Site API beklenmeyen bir yanıt döndürdü (HTTP ${status}).`,
        details: detail,
      };
  }
}

export function validateFeedQueryInput(raw: {
  type?: unknown;
  limit?: unknown;
  since?: unknown;
  cursor?: unknown;
  fetchAll?: unknown;
}): { ok: true; params: FeedQueryParams } | { ok: false; error: ApiErrorPayload } {
  const rawType = typeof raw.type === 'string' && raw.type.trim() ? raw.type.trim() : 'all';
  if (rawType !== 'all' && rawType !== 'material' && rawType !== 'news') {
    return {
      ok: false,
      error: {
        ok: false,
        code: 'BAD_REQUEST',
        httpStatus: 400,
        message: 'Geçersiz içerik türü (type). Yalnızca all, material veya news kullanılabilir.',
      },
    };
  }

  let limit = 20;
  if (raw.limit !== undefined && raw.limit !== null && String(raw.limit).trim() !== '') {
    const parsedLimit = Number(raw.limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      return {
        ok: false,
        error: {
          ok: false,
          code: 'BAD_REQUEST',
          httpStatus: 400,
          message: 'Limit değeri 1 ile 50 arasında tam sayı olmalıdır.',
        },
      };
    }
    limit = parsedLimit;
  }

  let since: string | null = null;
  if (typeof raw.since === 'string' && raw.since.trim() !== '') {
    const trimmed = raw.since.trim();
    const parsedTime = Date.parse(trimmed);
    if (Number.isNaN(parsedTime)) {
      return {
        ok: false,
        error: {
          ok: false,
          code: 'BAD_REQUEST',
          httpStatus: 400,
          message: 'since parametresi geçerli bir ISO-8601 tarih biçiminde olmalıdır.',
        },
      };
    }
    since = trimmed;
  }

  let cursor: string | null = null;
  if (typeof raw.cursor === 'string' && raw.cursor.trim() !== '') {
    const trimmed = raw.cursor.trim();
    if (trimmed.length > 512) {
      return {
        ok: false,
        error: {
          ok: false,
          code: 'BAD_REQUEST',
          httpStatus: 400,
          message: 'cursor parametresi izin verilen uzunluğu aşıyor.',
        },
      };
    }
    cursor = trimmed;
  }

  const fetchAll = raw.fetchAll === true || raw.fetchAll === 'true' || raw.fetchAll === '1';

  return {
    ok: true,
    params: {
      type: rawType,
      limit,
      since,
      cursor,
      fetchAll,
    },
  };
}

function isValidFeedItem(value: unknown): value is FeedItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || !item.id.trim()) return false;
  if (item.type !== 'material' && item.type !== 'news') return false;
  if (typeof item.slug !== 'string' || typeof item.title !== 'string') return false;
  if (typeof item.publishedAt !== 'string' || typeof item.updatedAt !== 'string') return false;
  if (!item.urls || typeof (item.urls as Record<string, unknown>).canonical !== 'string') {
    return false;
  }
  return true;
}

export function normalizeFeedResponse(payload: unknown): FeedResponse | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  if (!Array.isArray(obj.items)) return null;
  if (!obj.pagination || typeof obj.pagination !== 'object') return null;
  if (!obj.meta || typeof obj.meta !== 'object') return null;

  const paginationObj = obj.pagination as Record<string, unknown>;
  const metaObj = obj.meta as Record<string, unknown>;

  const normalizedItems: FeedItem[] = [];
  for (const rawItem of obj.items) {
    if (!isValidFeedItem(rawItem)) {
      return null;
    }
    const rawBadges = (rawItem.badges && typeof rawItem.badges === 'object'
      ? (rawItem.badges as unknown as Record<string, unknown>)
      : {}) as Record<string, unknown>;

    const rawAsset =
      rawItem.asset && typeof rawItem.asset === 'object'
        ? (rawItem.asset as unknown as Record<string, unknown>)
        : null;

    normalizedItems.push({
      id: rawItem.id,
      type: rawItem.type,
      slug: rawItem.slug,
      title: rawItem.title,
      summary: typeof rawItem.summary === 'string' ? rawItem.summary : '',
      publishedAt: rawItem.publishedAt,
      updatedAt: rawItem.updatedAt,
      badges: {
        class: typeof rawBadges.class === 'string' ? rawBadges.class : null,
        lesson: typeof rawBadges.lesson === 'string' ? rawBadges.lesson : null,
        topic: typeof rawBadges.topic === 'string' ? rawBadges.topic : null,
      },
      urls: {
        canonical: rawItem.urls.canonical,
      },
      asset:
        rawAsset &&
        typeof rawAsset.downloadUrl === 'string' &&
        typeof rawAsset.fileName === 'string' &&
        typeof rawAsset.mimeType === 'string'
          ? {
              downloadUrl: rawAsset.downloadUrl,
              fileName: rawAsset.fileName,
              mimeType: rawAsset.mimeType,
            }
          : null,
    });
  }

  return {
    items: normalizedItems,
    pagination: {
      limit: typeof paginationObj.limit === 'number' ? paginationObj.limit : 20,
      hasMore: Boolean(paginationObj.hasMore),
      nextCursor: typeof paginationObj.nextCursor === 'string' ? paginationObj.nextCursor : null,
    },
    meta: {
      type:
        metaObj.type === 'material' || metaObj.type === 'news' || metaObj.type === 'all'
          ? metaObj.type
          : 'all',
      since: typeof metaObj.since === 'string' ? metaObj.since : null,
      generatedAt:
        typeof metaObj.generatedAt === 'string'
          ? metaObj.generatedAt
          : new Date().toISOString(),
    },
  };
}

export async function fetchSingleFeedPage(
  params: FeedQueryParams,
  env: FeedServiceEnv = getFeedEnv(),
  fetchImpl: FetchLike = fetch,
  skipHostValidationForTest = false,
): Promise<{ ok: true; data: FeedResponse } | { ok: false; error: ApiErrorPayload }> {
  if (!env.socialFeedSecret) {
    return {
      ok: false,
      error: {
        ok: false,
        code: 'CONFIG_MISSING',
        httpStatus: 503,
        message:
          'Yerel sunucuda SOCIAL_FEED_SECRET tanımlı değil. Gerçek verileri çekmek için proje kökündeki .env.local dosyasına SOCIAL_FEED_SECRET değerini ekleyin.',
      },
    };
  }

  if (!skipHostValidationForTest) {
    const endpointCheck = validateFeedEndpointUrl(env.siteFeedUrl);
    if (!endpointCheck.valid) {
      return {
        ok: false,
        error: {
          ok: false,
          code: endpointCheck.code || 'BAD_REQUEST',
          httpStatus: 400,
          message: endpointCheck.reason || 'SITE_FEED_URL geçersiz.',
        },
      };
    }
  }

  const targetUrl = new URL(env.siteFeedUrl);
  targetUrl.searchParams.set('type', params.type);
  targetUrl.searchParams.set('limit', String(params.limit));
  if (params.since) {
    targetUrl.searchParams.set('since', params.since);
  }
  if (params.cursor) {
    targetUrl.searchParams.set('cursor', params.cursor);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FEED_FETCH_TIMEOUT_MS);

  try {
    let currentUrl = targetUrl.toString();
    let response: globalThis.Response | null = null;

    for (let hop = 0; hop <= 2; hop += 1) {
      response = await fetchImpl(currentUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${env.socialFeedSecret}`,
          Accept: 'application/json',
          'User-Agent': 'OgretmenBusra-SocialCenter/1.0',
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location || hop === 2) {
          return {
            ok: false,
            error: {
              ok: false,
              code: 'FORBIDDEN_HOST',
              httpStatus: 502,
              message: 'Site API yönlendirmesi doğrulanamadı.',
            },
          };
        }
        const resolved = new URL(location, currentUrl).toString();
        if (!skipHostValidationForTest) {
          const nextCheck = validateFeedEndpointUrl(resolved);
          if (!nextCheck.valid) {
            return {
              ok: false,
              error: {
                ok: false,
                code: 'FORBIDDEN_HOST',
                httpStatus: 403,
                message:
                  nextCheck.reason ||
                  'Site API izin verilmeyen bir alan adına yönlendirdiği için istek durduruldu.',
              },
            };
          }
        }
        currentUrl = resolved;
        continue;
      }

      break;
    }

    if (!response) {
      return {
        ok: false,
        error: {
          ok: false,
          code: 'NETWORK_ERROR',
          httpStatus: 502,
          message: 'Site API yanıtı alınamadı.',
        },
      };
    }

    if (!response.ok) {
      let safeDetail: string | undefined;
      try {
        const text = await response.text();
        if (text) {
          safeDetail = redactSecrets(text.slice(0, 240), [env.socialFeedSecret]);
        }
      } catch {
        safeDetail = undefined;
      }
      return {
        ok: false,
        error: mapUpstreamHttpError(response.status, safeDetail),
      };
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      return {
        ok: false,
        error: {
          ok: false,
          code: 'INVALID_RESPONSE',
          httpStatus: 502,
          message: 'Site API geçerli JSON yanıtı döndürmedi.',
        },
      };
    }

    const normalized = normalizeFeedResponse(json);
    if (!normalized) {
      return {
        ok: false,
        error: {
          ok: false,
          code: 'INVALID_RESPONSE',
          httpStatus: 502,
          message:
            'Site API yanıtı beklenen items / pagination / meta veri sözleşmesine uymuyor.',
        },
      };
    }

    return { ok: true, data: normalized };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Ağ hatası';
    const safeMsg = redactSecrets(rawMsg, [env.socialFeedSecret]);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      error: {
        ok: false,
        code: 'NETWORK_ERROR',
        httpStatus: 502,
        message: isAbort
          ? 'ogretmenbusra.com API isteği zaman aşımına uğradı.'
          : 'ogretmenbusra.com API sunucusuna bağlanılamadı. İnternet bağlantısını ve SITE_FEED_URL adresini kontrol edin.',
        details: safeMsg,
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchFeedWithPagination(
  params: FeedQueryParams,
  env: FeedServiceEnv = getFeedEnv(),
  fetchImpl: FetchLike = fetch,
  skipHostValidationForTest = false,
): Promise<FeedSyncApiSuccess | ApiErrorPayload> {
  const allItems: FeedItem[] = [];
  const seenCursors = new Set<string>();
  let currentCursor: string | null = params.cursor ?? null;
  let pagesFetched = 0;
  let lastMeta: FeedMeta = {
    type: params.type,
    since: params.since ?? null,
    generatedAt: new Date().toISOString(),
  };
  let hasMore = false;
  let nextCursor: string | null = null;

  do {
    if (currentCursor) {
      if (seenCursors.has(currentCursor)) {
        return {
          ok: false,
          code: 'INVALID_RESPONSE',
          httpStatus: 502,
          message: 'Sayfalama imleci (nextCursor) döngüye girdi; senkronizasyon güvenli şekilde durduruldu.',
        };
      }
      seenCursors.add(currentCursor);
    }

    const pageResult = await fetchSingleFeedPage(
      {
        type: params.type,
        limit: params.limit,
        since: params.since,
        cursor: currentCursor,
      },
      env,
      fetchImpl,
      skipHostValidationForTest,
    );

    if (!pageResult.ok) {
      // Fail whole sync cleanly so caller never advances lastSuccessfulSyncAt
      return pageResult.error;
    }

    pagesFetched += 1;
    allItems.push(...pageResult.data.items);
    lastMeta = pageResult.data.meta;
    hasMore = pageResult.data.pagination.hasMore;
    nextCursor = pageResult.data.pagination.nextCursor;

    if (!params.fetchAll) {
      break;
    }

    if (hasMore && !nextCursor) {
      break;
    }

    currentCursor = nextCursor;
  } while (hasMore && pagesFetched < MAX_SYNC_PAGES);

  return {
    ok: true,
    items: allItems,
    pagesFetched,
    hasMore,
    nextCursor,
    meta: lastMeta,
  };
}

export async function testFeedConnection(
  env: FeedServiceEnv = getFeedEnv(),
  fetchImpl: FetchLike = fetch,
  skipHostValidationForTest = false,
): Promise<ConnectionTestResult> {
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();

  const result = await fetchSingleFeedPage(
    { type: 'all', limit: 1 },
    env,
    fetchImpl,
    skipHostValidationForTest,
  );

  const latencyMs = Date.now() - startedAt;

  if (!result.ok) {
    return {
      ok: false,
      httpStatus: result.error.httpStatus,
      code: result.error.code,
      message: result.error.message,
      checkedAt,
      latencyMs,
    };
  }

  return {
    ok: true,
    httpStatus: 200,
    message: 'ogretmenbusra.com API bağlantısı doğrulandı.',
    checkedAt,
    sampleCount: result.data.items.length,
    generatedAt: result.data.meta.generatedAt,
    latencyMs,
  };
}
