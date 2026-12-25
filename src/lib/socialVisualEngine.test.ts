import test from 'node:test';
import assert from 'node:assert/strict';
import type { FeedItem } from '../types/content';
import {
  buildTurkishKickerText,
  buildVisualFileName,
  VISUAL_FORMAT_SPECS,
  wrapTextLines,
} from './socialVisualEngine';

test('VISUAL_FORMAT_SPECS defines exact required dimensions for all 5 social outputs', () => {
  assert.equal(VISUAL_FORMAT_SPECS.instagram_post.width, 1080);
  assert.equal(VISUAL_FORMAT_SPECS.instagram_post.height, 1350);

  assert.equal(VISUAL_FORMAT_SPECS.instagram_story.width, 1080);
  assert.equal(VISUAL_FORMAT_SPECS.instagram_story.height, 1920);

  assert.equal(VISUAL_FORMAT_SPECS.x_post.width, 1200);
  assert.equal(VISUAL_FORMAT_SPECS.x_post.height, 630);

  assert.equal(VISUAL_FORMAT_SPECS.telegram.width, 1080);
  assert.equal(VISUAL_FORMAT_SPECS.telegram.height, 1080);

  assert.equal(VISUAL_FORMAT_SPECS.whatsapp.width, 1080);
  assert.equal(VISUAL_FORMAT_SPECS.whatsapp.height, 1080);
});

test('buildTurkishKickerText uses Turkish-aware uppercase for İ/I/Ş/Ğ/Ü/Ö/Ç', () => {
  const item: FeedItem = {
    id: 'm1',
    type: 'material',
    slug: 'ilkokul-siir',
    title: 'Şiir',
    summary: '',
    publishedAt: '2026-12-25T09:00:00.000Z',
    updatedAt: '2026-12-25T09:00:00.000Z',
    badges: { class: '1. Sınıf', lesson: 'Türkçe', topic: 'İlk Okuma Yazma' },
    urls: { canonical: 'https://ogretmenbusra.com/materyal/ilkokul-siir' },
    asset: null,
  };
  const kicker = buildTurkishKickerText(item);
  assert.equal(kicker, '1. SINIF · TÜRKÇE · İLK OKUMA YAZMA');
});

test('wrapTextLines wraps cleanly and adds ellipsis when exceeding maxLines', () => {
  const measure = (s: string) => s.length * 10;
  const lines = wrapTextLines(
    'Öğretmenler için hazırlanmış çok kapsamlı okuma yazma etkinliği',
    220,
    2,
    measure,
  );
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith('…'));
});

test('buildVisualFileName produces clean PNG filenames with dimensions', () => {
  assert.equal(
    buildVisualFileName('a-sesi-etkinligi', 'instagram_post'),
    'a-sesi-etkinligi-instagram_post-1080x1350.png',
  );
  assert.equal(
    buildVisualFileName('a-sesi-etkinligi', 'instagram_story'),
    'a-sesi-etkinligi-instagram_story-1080x1920.png',
  );
});
