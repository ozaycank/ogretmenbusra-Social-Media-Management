import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedAssetMime,
  redactSecrets,
  resolveBindHost,
  validateAllowedAssetUrl,
  validateFeedEndpointUrl,
  validateOgParams,
  validateRedirectTarget,
} from './security';

test('validateAllowedAssetUrl allows only HTTPS on r2.ogretmenbusra.com and ogretmenbusra.com', () => {
  const okR2 = validateAllowedAssetUrl('https://r2.ogretmenbusra.com/uploads/a-sesi.pdf');
  assert.equal(okR2.valid, true);

  const okSite = validateAllowedAssetUrl('https://ogretmenbusra.com/assets/kapak.jpg');
  assert.equal(okSite.valid, true);

  // HTTP must be blocked
  const httpBlocked = validateAllowedAssetUrl('http://r2.ogretmenbusra.com/uploads/a-sesi.pdf');
  assert.equal(httpBlocked.valid, false);
  assert.equal(httpBlocked.code, 'FORBIDDEN_HOST');

  // SSRF targets must be blocked
  for (const blockedUrl of [
    'https://127.0.0.1/secret',
    'https://localhost/admin',
    'https://169.254.169.254/latest/meta-data/',
    'https://evil.com/file.pdf',
    'https://r2.ogretmenbusra.com.evil.com/a.pdf',
    'https://user:pass@r2.ogretmenbusra.com/a.pdf',
    'https://r2.ogretmenbusra.com:8443/a.pdf',
  ]) {
    const res = validateAllowedAssetUrl(blockedUrl);
    assert.equal(res.valid, false, `Expected ${blockedUrl} to be blocked`);
  }
});

test('validateRedirectTarget re-checks redirect destination against allowlist', () => {
  const base = new URL('https://ogretmenbusra.com/uploads/file.pdf');

  const safeRelative = validateRedirectTarget(base, '/uploads/v2/file.pdf');
  assert.equal(safeRelative.valid, true);

  const safeR2 = validateRedirectTarget(base, 'https://r2.ogretmenbusra.com/uploads/file.pdf');
  assert.equal(safeR2.valid, true);

  const safeWww = validateRedirectTarget(base, 'https://www.ogretmenbusra.com/api/og?type=material&slug=a-sesi');
  assert.equal(safeWww.valid, true);

  const evilRedirect = validateRedirectTarget(base, 'https://169.254.169.254/metadata');
  assert.equal(evilRedirect.valid, false);
  assert.equal(evilRedirect.code, 'FORBIDDEN_HOST');

  const downgradeRedirect = validateRedirectTarget(base, 'http://r2.ogretmenbusra.com/uploads/file.pdf');
  assert.equal(downgradeRedirect.valid, false);
});

test('isAllowedAssetMime validates allowed MIME types and rejects HTML/SVG', () => {
  const pdfUrl = new URL('https://r2.ogretmenbusra.com/uploads/test.pdf');
  assert.equal(isAllowedAssetMime('application/pdf; charset=binary', pdfUrl), true);
  assert.equal(isAllowedAssetMime('application/octet-stream', pdfUrl), true);

  const htmlUrl = new URL('https://ogretmenbusra.com/page.html');
  assert.equal(isAllowedAssetMime('text/html', htmlUrl), false);
  assert.equal(isAllowedAssetMime('image/svg+xml', htmlUrl), false);
  assert.equal(isAllowedAssetMime('application/octet-stream', htmlUrl), false);
});

test('validateOgParams accepts valid material/news slugs and blocks traversal/injection', () => {
  assert.equal(validateOgParams('material', 'a-sesi-etkinligi').valid, true);
  assert.equal(validateOgParams('news', 'yariyil-tatili-2026').valid, true);
  assert.equal(validateOgParams('other', 'a-sesi').valid, false);
  assert.equal(validateOgParams('material', '../etc/passwd').valid, false);
  assert.equal(validateOgParams('material', 'a-sesi?evil=1').valid, false);
});

test('redactSecrets strips secret values from error logs', () => {
  const raw = 'Authorization Bearer super-secret-token-999 failed for super-secret-token-999';
  const safe = redactSecrets(raw, ['super-secret-token-999']);
  assert.equal(safe.includes('super-secret-token-999'), false);
  assert.equal(safe.includes('[GİZLİ]'), true);
});

test('validateFeedEndpointUrl enforces HTTPS ogretmenbusra.com endpoint', () => {
  assert.equal(validateFeedEndpointUrl('https://ogretmenbusra.com/api/social/feed').valid, true);
  assert.equal(validateFeedEndpointUrl('http://ogretmenbusra.com/api/social/feed').valid, false);
  assert.equal(validateFeedEndpointUrl('https://attacker.example/api/social/feed').valid, false);
});

test('resolveBindHost uses 127.0.0.1 locally and 0.0.0.0 in AI Studio Preview', () => {
  // Local Windows with HOST unset
  assert.equal(resolveBindHost({}), '127.0.0.1');
  // Local Windows with explicit loopback HOST
  assert.equal(resolveBindHost({ HOST: '127.0.0.1' }), '127.0.0.1');
  assert.equal(resolveBindHost({ HOST: 'localhost' }), 'localhost');
  // Local Windows rejects non-loopback exposure back to 127.0.0.1
  assert.equal(resolveBindHost({ HOST: '0.0.0.0' }), '127.0.0.1');

  // AI Studio Build Preview (APP_URL present) binds to 0.0.0.0 even when HOST is omitted or 127.0.0.1
  assert.equal(
    resolveBindHost({ APP_URL: 'https://ais-dev-example.run.app' }),
    '0.0.0.0',
  );
  assert.equal(
    resolveBindHost({ APP_URL: 'https://ais-dev-example.run.app', HOST: '127.0.0.1' }),
    '0.0.0.0',
  );
});

