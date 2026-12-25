import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchFeedWithPagination,
  mapUpstreamHttpError,
  testFeedConnection,
  validateFeedQueryInput,
  type FetchLike,
} from './feedService';

test('validateFeedQueryInput validates type, limit, since, and cursor', () => {
  const ok = validateFeedQueryInput({
    type: 'material',
    limit: '20',
    since: '2026-12-25T09:00:00.000Z',
    cursor: 'cur_2',
    fetchAll: 'true',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.params.type, 'material');
    assert.equal(ok.params.limit, 20);
    assert.equal(ok.params.fetchAll, true);
  }

  const badType = validateFeedQueryInput({ type: 'video' });
  assert.equal(badType.ok, false);

  const badLimit = validateFeedQueryInput({ limit: '99' });
  assert.equal(badLimit.ok, false);

  const badSince = validateFeedQueryInput({ since: 'not-a-date' });
  assert.equal(badSince.ok, false);
});

test('mapUpstreamHttpError produces clear Turkish error messages for 503, 401, 400, 500', () => {
  assert.equal(mapUpstreamHttpError(503).code, 'SERVICE_UNAVAILABLE');
  assert.match(mapUpstreamHttpError(503).message, /SOCIAL_FEED_SECRET/);

  assert.equal(mapUpstreamHttpError(401).code, 'UNAUTHORIZED');
  assert.match(mapUpstreamHttpError(401).message, /Yetkilendirme başarısız/);

  assert.equal(mapUpstreamHttpError(400).code, 'BAD_REQUEST');
  assert.equal(mapUpstreamHttpError(500).code, 'UPSTREAM_ERROR');
});

test('fetchFeedWithPagination fails honestly when SOCIAL_FEED_SECRET is missing', async () => {
  const result = await fetchFeedWithPagination(
    { type: 'all', limit: 20, fetchAll: true },
    { siteFeedUrl: 'https://ogretmenbusra.com/api/social/feed', socialFeedSecret: '' },
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, 'CONFIG_MISSING');
  }
});

test('fetchFeedWithPagination follows nextCursor until hasMore is false and sends Bearer header', async () => {
  const requestedUrls: string[] = [];
  let capturedAuth = '';

  const mockFetch: FetchLike = async (input, init) => {
    const urlStr = String(input);
    requestedUrls.push(urlStr);
    const headers = (init?.headers || {}) as Record<string, string>;
    capturedAuth = headers.Authorization || '';

    const parsed = new URL(urlStr);
    const cursor = parsed.searchParams.get('cursor');

    if (!cursor) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'material_1',
              type: 'material',
              slug: 'a-sesi',
              title: 'A Sesi',
              summary: 'Özet 1',
              publishedAt: '2026-12-25T09:00:00.000Z',
              updatedAt: '2026-12-25T09:15:00.000Z',
              badges: { class: '1. Sınıf', lesson: 'Türkçe', topic: 'Etkinlik' },
              urls: { canonical: 'https://ogretmenbusra.com/materyal/a-sesi' },
              asset: null,
            },
          ],
          pagination: { limit: 1, hasMore: true, nextCursor: 'page_2' },
          meta: { type: 'all', since: null, generatedAt: '2026-12-25T10:00:00.000Z' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({
        items: [
          {
            id: 'news_2',
            type: 'news',
            slug: 'egitim-haberi',
            title: 'Eğitim Haberi',
            summary: 'Özet 2',
            publishedAt: '2026-12-24T09:00:00.000Z',
            updatedAt: '2026-12-24T09:00:00.000Z',
            badges: { class: null, lesson: null, topic: 'Haber' },
            urls: { canonical: 'https://ogretmenbusra.com/haber/egitim-haberi' },
            asset: null,
          },
        ],
        pagination: { limit: 1, hasMore: false, nextCursor: null },
        meta: { type: 'all', since: null, generatedAt: '2026-12-25T10:00:05.000Z' },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  const result = await fetchFeedWithPagination(
    { type: 'all', limit: 1, fetchAll: true },
    { siteFeedUrl: 'https://ogretmenbusra.com/api/social/feed', socialFeedSecret: 'test-secret-123' },
    mockFetch,
  );

  assert.equal(result.ok, true);
  assert.equal(capturedAuth, 'Bearer test-secret-123');
  assert.equal(requestedUrls.length, 2);
  if (result.ok) {
    assert.equal(result.pagesFetched, 2);
    assert.equal(result.items.length, 2);
    assert.equal(result.hasMore, false);
    assert.equal(result.meta.generatedAt, '2026-12-25T10:00:05.000Z');
  }
});

test('fetchFeedWithPagination fails cleanly if page 2 returns 500 and never leaks token', async () => {
  let callCount = 0;
  const mockFetch: FetchLike = async () => {
    callCount += 1;
    if (callCount === 1) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'material_1',
              type: 'material',
              slug: 'a-sesi',
              title: 'A Sesi',
              summary: 'Özet',
              publishedAt: '2026-12-25T09:00:00.000Z',
              updatedAt: '2026-12-25T09:15:00.000Z',
              badges: { class: null, lesson: null, topic: null },
              urls: { canonical: 'https://ogretmenbusra.com/materyal/a-sesi' },
              asset: null,
            },
          ],
          pagination: { limit: 1, hasMore: true, nextCursor: 'p2' },
          meta: { type: 'all', since: null, generatedAt: '2026-12-25T10:00:00.000Z' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response('Internal failure echoing secret-xyz-789', { status: 500 });
  };

  const result = await fetchFeedWithPagination(
    { type: 'all', limit: 1, fetchAll: true },
    { siteFeedUrl: 'https://ogretmenbusra.com/api/social/feed', socialFeedSecret: 'secret-xyz-789' },
    mockFetch,
  );

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.httpStatus, 500);
    assert.equal(result.details?.includes('secret-xyz-789'), false);
  }
});

test('testFeedConnection reports 401 cleanly', async () => {
  const mockFetch: FetchLike = async () => new Response('Unauthorized', { status: 401 });
  const res = await testFeedConnection(
    { siteFeedUrl: 'https://ogretmenbusra.com/api/social/feed', socialFeedSecret: 'wrong-key' },
    mockFetch,
  );
  assert.equal(res.ok, false);
  assert.equal(res.httpStatus, 401);
  assert.equal(res.code, 'UNAUTHORIZED');
});

test('fetchFeedWithPagination follows 308 redirect to www.ogretmenbusra.com and blocks external redirect', async () => {
  const seenUrls: string[] = [];
  const safeRedirectFetch: FetchLike = async (input) => {
    const urlStr = String(input);
    seenUrls.push(urlStr);
    if (urlStr.startsWith('https://ogretmenbusra.com/')) {
      return new Response(null, {
        status: 308,
        headers: { location: urlStr.replace('https://ogretmenbusra.com/', 'https://www.ogretmenbusra.com/') },
      });
    }
    return new Response(
      JSON.stringify({
        items: [],
        pagination: { limit: 1, hasMore: false, nextCursor: null },
        meta: { type: 'all', since: null, generatedAt: '2026-12-25T10:00:00.000Z' },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  const okRes = await fetchFeedWithPagination(
    { type: 'all', limit: 1, fetchAll: false },
    { siteFeedUrl: 'https://ogretmenbusra.com/api/social/feed', socialFeedSecret: 'secret-123' },
    safeRedirectFetch,
  );
  assert.equal(okRes.ok, true);
  assert.equal(seenUrls.length, 2);
  assert.ok(seenUrls[1].startsWith('https://www.ogretmenbusra.com/'));

  const evilRedirectFetch: FetchLike = async () =>
    new Response(null, {
      status: 308,
      headers: { location: 'https://evil.example/steal-token' },
    });

  const blockedRes = await fetchFeedWithPagination(
    { type: 'all', limit: 1, fetchAll: false },
    { siteFeedUrl: 'https://ogretmenbusra.com/api/social/feed', socialFeedSecret: 'secret-123' },
    evilRedirectFetch,
  );
  assert.equal(blockedRes.ok, false);
  if (!blockedRes.ok) {
    assert.equal(blockedRes.code, 'FORBIDDEN_HOST');
  }
});
