import type {
  FeedItem,
  PlatformState,
  SocialPlatform,
  StoredContentItem,
  WorkflowStatus,
} from '../types/content';

export function createInitialPlatformStates(): Record<SocialPlatform, PlatformState> {
  return {
    telegram: { status: 'draft', updatedAt: null, messageId: null, errorMessage: null },
    instagram: { status: 'draft', updatedAt: null, messageId: null, errorMessage: null },
    x: { status: 'draft', updatedAt: null, messageId: null, errorMessage: null },
    whatsapp: { status: 'draft', updatedAt: null, messageId: null, errorMessage: null },
  };
}

export interface MergeSyncInput {
  existingItems: StoredContentItem[];
  incomingItems: FeedItem[];
  isInitialSync: boolean;
  archiveInitialSync: boolean;
  syncTimestamp: string;
  dataSource: 'live' | 'demo';
}

export interface MergeSyncResult {
  mergedItems: StoredContentItem[];
  addedCount: number;
  updatedCount: number;
  archivedCount: number;
  skippedCount: number;
}

/**
 * Pure deterministic sync merge logic:
 * - Deduplicates strictly by `id` (both against existing records and duplicate IDs inside incoming pages).
 * - On initial sync (when archiveInitialSync=true), historical items are stored as `archived` rather than `draft`.
 * - On subsequent syncs, newly discovered items enter `draft` (waiting to be prepared for social sharing).
 * - When an existing `id` arrives with a changed `updatedAt`, updates content fields, bumps `revision`, and marks `hasUnpublishedUpdate = true`.
 * - When an existing `id` arrives with identical `updatedAt`, does not create a duplicate or overwrite local workflow status.
 */
export function mergeSyncedFeedItems(input: MergeSyncInput): MergeSyncResult {
  const map = new Map<string, StoredContentItem>();
  for (const existing of input.existingItems) {
    map.set(existing.id, existing);
  }

  let addedCount = 0;
  let updatedCount = 0;
  let archivedCount = 0;
  let skippedCount = 0;

  // Deduplicate incoming batch by id (keeping the record with latest updatedAt if duplicated across pages)
  const dedupedIncoming = new Map<string, FeedItem>();
  for (const item of input.incomingItems) {
    const prev = dedupedIncoming.get(item.id);
    if (!prev || Date.parse(item.updatedAt) >= Date.parse(prev.updatedAt)) {
      dedupedIncoming.set(item.id, item);
    }
  }

  for (const incoming of dedupedIncoming.values()) {
    const existing = map.get(incoming.id);

    if (!existing) {
      const initialStatus: WorkflowStatus =
        input.isInitialSync && input.archiveInitialSync ? 'archived' : 'draft';

      const created: StoredContentItem = {
        ...incoming,
        workflowStatus: initialStatus,
        dataSource: input.dataSource,
        revision: 1,
        hasUnpublishedUpdate: false,
        firstSyncedAt: input.syncTimestamp,
        lastSyncedAt: input.syncTimestamp,
        lastUpdatedDetectedAt: null,
        platforms: createInitialPlatformStates(),
        localFallbackFile: null,
      };

      map.set(incoming.id, created);
      if (initialStatus === 'archived') {
        archivedCount += 1;
      } else {
        addedCount += 1;
      }
      continue;
    }

    // Existing record found: check if updatedAt changed
    if (existing.updatedAt !== incoming.updatedAt) {
      const updated: StoredContentItem = {
        ...existing,
        type: incoming.type,
        slug: incoming.slug,
        title: incoming.title,
        summary: incoming.summary,
        publishedAt: incoming.publishedAt,
        updatedAt: incoming.updatedAt,
        badges: { ...incoming.badges },
        urls: { ...incoming.urls },
        asset: incoming.asset ? { ...incoming.asset } : null,
        dataSource: input.dataSource,
        revision: existing.revision + 1,
        hasUnpublishedUpdate: true,
        lastSyncedAt: input.syncTimestamp,
        lastUpdatedDetectedAt: input.syncTimestamp,
      };
      map.set(incoming.id, updated);
      updatedCount += 1;
    } else {
      // Unchanged item: keep local workflow/history intact, only refresh lastSyncedAt
      map.set(incoming.id, {
        ...existing,
        lastSyncedAt: input.syncTimestamp,
      });
      skippedCount += 1;
    }
  }

  const mergedItems = Array.from(map.values()).sort((a, b) => {
    const diff = Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    return Number.isNaN(diff) ? 0 : diff;
  });

  return {
    mergedItems,
    addedCount,
    updatedCount,
    archivedCount,
    skippedCount,
  };
}

/**
 * Computes the next `lastSuccessfulSyncAt` value only when the full sync succeeded.
 * On failure, returns `previousSyncAt` unchanged so no items are missed on retry.
 */
export function resolveNextSyncTimestamp(params: {
  syncSucceeded: boolean;
  previousSyncAt: string | null;
  responseGeneratedAt?: string | null;
  fallbackNow: string;
}): string | null {
  if (!params.syncSucceeded) {
    return params.previousSyncAt;
  }

  if (params.responseGeneratedAt && !Number.isNaN(Date.parse(params.responseGeneratedAt))) {
    return params.responseGeneratedAt;
  }

  return params.fallbackNow;
}
