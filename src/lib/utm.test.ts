import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlatformUtmUrl, buildXIntentUrl } from './utm';

test('buildPlatformUtmUrl adds exact UTM params for each platform without mutating canonical path', () => {
  const tg = buildPlatformUtmUrl({
    canonicalUrl: 'https://ogretmenbusra.com/materyal/a-sesi-etkinligi',
    platform: 'telegram',
    contentType: 'material',
    slug: 'a-sesi-etkinligi',
  });
  const parsedTg = new URL(tg);
  assert.equal(parsedTg.origin, 'https://ogretmenbusra.com');
  assert.equal(parsedTg.pathname, '/materyal/a-sesi-etkinligi');
  assert.equal(parsedTg.searchParams.get('utm_source'), 'telegram');
  assert.equal(parsedTg.searchParams.get('utm_medium'), 'social');
  assert.equal(parsedTg.searchParams.get('utm_campaign'), 'material');
  assert.equal(parsedTg.searchParams.get('utm_content'), 'a-sesi-etkinligi');

  const newsIg = buildPlatformUtmUrl({
    canonicalUrl: 'https://ogretmenbusra.com/haber/yariyil-tatili?ref=home',
    platform: 'instagram',
    contentType: 'news',
    slug: 'yariyil-tatili',
  });
  const parsedIg = new URL(newsIg);
  assert.equal(parsedIg.searchParams.get('ref'), 'home');
  assert.equal(parsedIg.searchParams.get('utm_source'), 'instagram');
  assert.equal(parsedIg.searchParams.get('utm_campaign'), 'news');
  assert.equal(parsedIg.searchParams.get('utm_content'), 'yariyil-tatili');
});

test('buildPlatformUtmUrl blocks javascript: or non-https schemes safely', () => {
  const safe = buildPlatformUtmUrl({
    canonicalUrl: 'javascript:alert(1)',
    platform: 'x',
    contentType: 'material',
    slug: 'test',
  });
  assert.equal(safe, 'https://ogretmenbusra.com');
});

test('buildXIntentUrl constructs official x.com/intent/post link', () => {
  const url = buildXIntentUrl('Merhaba öğretmenler');
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://x.com');
  assert.equal(parsed.pathname, '/intent/post');
  assert.equal(parsed.searchParams.get('text'), 'Merhaba öğretmenler');
});
