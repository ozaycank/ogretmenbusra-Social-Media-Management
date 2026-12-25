import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPublishTransactionId,
  findSentTelegramRecordForCurrentRevision,
  findUnverifiedTelegramRecordForCurrentRevision,
  getTelegramInlineButtonLabel,
} from './telegramPublish';
import type { PublishHistoryEntry, StoredContentItem } from '../types/content';

function makeStoredItem(overrides?: Partial<StoredContentItem>): StoredContentItem {
  return {
    id: 'material_42',
    type: 'material',
    slug: 'a-sesi-etkinligi',
    title: 'A Sesi Etkinliği',
    summary: '1. sınıf Türkçe çalışması',
    publishedAt: '2026-12-25T09:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
    badges: { class: '1. Sınıf', lesson: 'Türkçe', topic: 'İlk Okuma' },
    urls: { canonical: 'https://ogretmenbusra.com/materyal/a-sesi-etkinligi' },
    asset: null,
    workflowStatus: 'draft',
    dataSource: 'live',
    revision: 1,
    hasUnpublishedUpdate: false,
    firstSyncedAt: '2026-12-25T10:00:00.000Z',
    lastSyncedAt: '2026-12-25T10:00:00.000Z',
    lastUpdatedDetectedAt: null,
    platforms: {
      telegram: { status: 'draft', updatedAt: null },
      instagram: { status: 'draft', updatedAt: null },
      x: { status: 'draft', updatedAt: null },
      whatsapp: { status: 'draft', updatedAt: null },
    },
    localFallbackFile: null,
    ...overrides,
  };
}

test('buildPublishTransactionId incorporates contentId, updatedAt, platform, and revision', () => {
  const tx1 = buildPublishTransactionId({
    contentId: 'material_42',
    updatedAt: '2026-12-25T10:00:00.000Z',
    platform: 'telegram',
    revision: 1,
  });
  const tx2 = buildPublishTransactionId({
    contentId: 'material_42',
    updatedAt: '2026-12-25T12:00:00.000Z',
    platform: 'telegram',
    revision: 2,
  });

  assert.equal(tx1, 'telegram::material_42::2026-12-25T10:00:00.000Z::r1');
  assert.notEqual(tx1, tx2);
});

test('findSentTelegramRecordForCurrentRevision blocks same revision resend and allows updated revision', () => {
  const tx1 = buildPublishTransactionId({
    contentId: 'material_42',
    updatedAt: '2026-12-25T10:00:00.000Z',
    platform: 'telegram',
    revision: 1,
  });

  const sentHistory: PublishHistoryEntry[] = [
    {
      id: 'pub_1',
      contentId: 'material_42',
      contentTitle: 'A Sesi Etkinliği',
      contentType: 'material',
      platform: 'telegram',
      status: 'telegram_sent',
      timestamp: '2026-12-25T10:05:00.000Z',
      messageId: '8821',
      channelInfo: 'Öğretmen Büşra',
      transactionId: tx1,
      dataSource: 'live',
    },
  ];

  const sameRev = makeStoredItem();
  const foundSame = findSentTelegramRecordForCurrentRevision(sameRev, sentHistory);
  assert.ok(foundSame);
  assert.equal(foundSame.messageId, '8821');

  // After site content updates (new updatedAt + revision 2), it can be published again cleanly
  const updatedRev = makeStoredItem({
    updatedAt: '2026-12-26T09:00:00.000Z',
    revision: 2,
    hasUnpublishedUpdate: true,
  });
  const foundUpdated = findSentTelegramRecordForCurrentRevision(updatedRev, sentHistory);
  assert.equal(foundUpdated, null);
});

test('findUnverifiedTelegramRecordForCurrentRevision detects ambiguous timeout records', () => {
  const item = makeStoredItem();
  const tx1 = buildPublishTransactionId({
    contentId: item.id,
    updatedAt: item.updatedAt,
    platform: 'telegram',
    revision: item.revision,
  });

  const history: PublishHistoryEntry[] = [
    {
      id: 'pub_2',
      contentId: item.id,
      contentTitle: item.title,
      contentType: item.type,
      platform: 'telegram',
      status: 'unverified',
      timestamp: '2026-12-25T10:06:00.000Z',
      transactionId: tx1,
      errorMessage: 'Sonuç doğrulanamadı',
      dataSource: 'live',
    },
  ];

  assert.ok(findUnverifiedTelegramRecordForCurrentRevision(item, history));
  assert.match(getTelegramInlineButtonLabel('material'), /ogretmenbusra\.com/);
  assert.match(getTelegramInlineButtonLabel('news'), /ogretmenbusra\.com/);
});
