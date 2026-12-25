import test from 'node:test';
import assert from 'node:assert/strict';
import type { FeedItem } from '../types/content';
import { mergeSyncedFeedItems, resolveNextSyncTimestamp } from './syncEngine';

const sampleMaterial: FeedItem = {
  id: 'material_125',
  type: 'material',
  slug: 'a-sesi-etkinligi',
  title: '1. Sınıf Türkçe A Sesi Etkinliği',
  summary: 'A sesi öğretimine yönelik etkinlik.',
  publishedAt: '2026-12-25T09:00:00.000Z',
  updatedAt: '2026-12-25T09:15:00.000Z',
  badges: { class: '1. Sınıf', lesson: 'Türkçe', topic: 'Etkinlik' },
  urls: { canonical: 'https://ogretmenbusra.com/materyal/a-sesi-etkinligi' },
  asset: {
    downloadUrl: 'https://r2.ogretmenbusra.com/uploads/a-sesi.pdf',
    fileName: 'a-sesi.pdf',
    mimeType: 'application/pdf',
  },
};

test('initial sync stores historical items as archived instead of draft', () => {
  const result = mergeSyncedFeedItems({
    existingItems: [],
    incomingItems: [sampleMaterial],
    isInitialSync: true,
    archiveInitialSync: true,
    syncTimestamp: '2026-12-25T10:00:00.000Z',
    dataSource: 'live',
  });

  assert.equal(result.archivedCount, 1);
  assert.equal(result.addedCount, 0);
  assert.equal(result.mergedItems.length, 1);
  assert.equal(result.mergedItems[0].workflowStatus, 'archived');
  assert.equal(result.mergedItems[0].revision, 1);
});

test('subsequent sync puts new items in draft and prevents duplicate records for same ID', () => {
  const initial = mergeSyncedFeedItems({
    existingItems: [],
    incomingItems: [sampleMaterial],
    isInitialSync: true,
    archiveInitialSync: true,
    syncTimestamp: '2026-12-25T10:00:00.000Z',
    dataSource: 'live',
  });

  const newNews: FeedItem = {
    id: 'news_50',
    type: 'news',
    slug: 'yeni-haber',
    title: 'Yeni Eğitim Haberi',
    summary: 'Özet',
    publishedAt: '2026-12-25T11:00:00.000Z',
    updatedAt: '2026-12-25T11:00:00.000Z',
    badges: { class: null, lesson: null, topic: null },
    urls: { canonical: 'https://ogretmenbusra.com/haber/yeni-haber' },
    asset: null,
  };

  const second = mergeSyncedFeedItems({
    existingItems: initial.mergedItems,
    incomingItems: [sampleMaterial, newNews, newNews],
    isInitialSync: false,
    archiveInitialSync: true,
    syncTimestamp: '2026-12-25T11:05:00.000Z',
    dataSource: 'live',
  });

  assert.equal(second.mergedItems.length, 2);
  assert.equal(second.addedCount, 1);
  assert.equal(second.skippedCount, 1);
  assert.equal(second.updatedCount, 0);

  const newsRecord = second.mergedItems.find((i) => i.id === 'news_50');
  const matRecord = second.mergedItems.find((i) => i.id === 'material_125');
  assert.equal(newsRecord?.workflowStatus, 'draft');
  assert.equal(matRecord?.workflowStatus, 'archived');
});

test('changed updatedAt updates existing item in place, bumps revision, and flags update', () => {
  const initial = mergeSyncedFeedItems({
    existingItems: [],
    incomingItems: [sampleMaterial],
    isInitialSync: true,
    archiveInitialSync: true,
    syncTimestamp: '2026-12-25T10:00:00.000Z',
    dataSource: 'live',
  });

  const modifiedMaterial: FeedItem = {
    ...sampleMaterial,
    title: '1. Sınıf Türkçe A Sesi Etkinliği (Güncellendi)',
    updatedAt: '2026-12-25T12:30:00.000Z',
  };

  const second = mergeSyncedFeedItems({
    existingItems: initial.mergedItems,
    incomingItems: [modifiedMaterial],
    isInitialSync: false,
    archiveInitialSync: true,
    syncTimestamp: '2026-12-25T12:35:00.000Z',
    dataSource: 'live',
  });

  assert.equal(second.mergedItems.length, 1);
  assert.equal(second.updatedCount, 1);
  assert.equal(second.mergedItems[0].title, '1. Sınıf Türkçe A Sesi Etkinliği (Güncellendi)');
  assert.equal(second.mergedItems[0].revision, 2);
  assert.equal(second.mergedItems[0].hasUnpublishedUpdate, true);
});

test('resolveNextSyncTimestamp never advances timestamp on failed sync', () => {
  const previous = '2026-12-25T09:00:00.000Z';
  const onFail = resolveNextSyncTimestamp({
    syncSucceeded: false,
    previousSyncAt: previous,
    responseGeneratedAt: '2026-12-25T12:00:00.000Z',
    fallbackNow: '2026-12-25T12:01:00.000Z',
  });
  assert.equal(onFail, previous);

  const onSuccess = resolveNextSyncTimestamp({
    syncSucceeded: true,
    previousSyncAt: previous,
    responseGeneratedAt: '2026-12-25T12:00:00.000Z',
    fallbackNow: '2026-12-25T12:01:00.000Z',
  });
  assert.equal(onSuccess, '2026-12-25T12:00:00.000Z');
});
