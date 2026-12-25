import test from 'node:test';
import assert from 'node:assert/strict';
import type { FeedItem } from '../types/content';
import { generatePlatformTemplates, X_MAX_CHARS } from './socialTemplates';

const sampleMaterial: FeedItem = {
  id: 'material_125',
  type: 'material',
  slug: 'a-sesi-etkinligi',
  title: '1. Sınıf Türkçe A Sesi Okuma ve Yazma Etkinliği',
  summary: 'İlk okuma yazma sürecinde A sesini tanıma ve pekiştirme çalışması.',
  publishedAt: '2026-12-25T09:00:00.000Z',
  updatedAt: '2026-12-25T09:15:00.000Z',
  badges: { class: '1. Sınıf', lesson: 'Türkçe', topic: 'İlk Okuma Yazma' },
  urls: { canonical: 'https://ogretmenbusra.com/materyal/a-sesi-etkinligi' },
  asset: {
    downloadUrl: 'https://r2.ogretmenbusra.com/uploads/a-sesi.pdf',
    fileName: 'a-sesi.pdf',
    mimeType: 'application/pdf',
  },
};

test('generatePlatformTemplates produces distinct Turkish copy for all 4 platforms', () => {
  const generated = generatePlatformTemplates(sampleMaterial);

  assert.notEqual(generated.telegram, generated.instagram);
  assert.notEqual(generated.telegram, generated.whatsapp);
  assert.notEqual(generated.telegram, generated.x);

  assert.match(generated.telegram, /utm_source=telegram/);
  assert.match(generated.whatsapp, /utm_source=whatsapp/);
  assert.match(generated.x, /utm_source=x/);
  assert.match(generated.instagram, /#ogretmenbusra/);
  assert.match(generated.instagram, /hikâyemizdeki/);
  assert.match(generated.telegram, /Türkçe/);
  assert.ok(generated.x.length <= X_MAX_CHARS);
});

test('X post stays strictly within 280 characters even with very long Turkish titles and summaries', () => {
  const longNews: FeedItem = {
    id: 'news_999',
    type: 'news',
    slug: 'cok-uzun-egitim-ogretim-yili-degerlendirme-ve-takvim-duyurusu-2026',
    title:
      '2026–2027 Eğitim Öğretim Yılı İlkokul ve Ortaokul Kademeleri İçin Kapsamlı Dönem Sonu Değerlendirme, Çalışma Takvimi ve Veli Bilgilendirme Rehberi',
    summary:
      'Öğretmenler, öğrenciler ve veliler için hazırlanan çok detaylı dönem sonu takvimi, okuma şenliği önerileri, karne haftası planlaması ve ikinci dönem başlangıç tarihleri tek sayfada toplandı.',
    publishedAt: '2026-12-25T09:00:00.000Z',
    updatedAt: '2026-12-25T09:00:00.000Z',
    badges: { class: null, lesson: null, topic: null },
    urls: {
      canonical:
        'https://ogretmenbusra.com/haber/cok-uzun-egitim-ogretim-yili-degerlendirme-ve-takvim-duyurusu-2026',
    },
    asset: null,
  };

  const generated = generatePlatformTemplates(longNews);
  assert.ok(
    generated.x.length <= X_MAX_CHARS,
    `Expected X length <= 280, got ${generated.x.length}`,
  );
  assert.match(generated.x, /utm_source=x/);
  assert.match(generated.telegram, /Eğitim Haberi/);
});
