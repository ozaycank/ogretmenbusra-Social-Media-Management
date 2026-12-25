import type {
  PublishHistoryEntry,
  StoredContentItem,
  SyncLogEntry,
  SyncSettings,
} from '../types/content';

const DB_NAME = 'ogretmenbusra_social_center_v1';
const DB_VERSION = 2;

const STORE_ITEMS = 'items';
const STORE_SYNC_LOGS = 'sync_logs';
const STORE_HISTORY = 'publish_history';
const STORE_META = 'meta';
const STORE_SOCIAL_DRAFTS = 'social_drafts';

export interface SocialDraftRecord {
  contentId: string;
  telegramText: string;
  instagramText: string;
  instagramStoryText: string;
  xText: string;
  whatsappText: string;
  selectedZipEntryPath: string | null;
  updatedAt: string;
}

export interface PersistedMetaState {
  lastSuccessfulSyncAt: string | null;
  initialSyncCompleted: boolean;
  settings: SyncSettings;
}

export const DEFAULT_SYNC_SETTINGS: SyncSettings = {
  pageLimit: 20,
  archiveInitialSync: true,
  defaultFeedType: 'all',
};

const memoryFallback = {
  items: new Map<string, StoredContentItem>(),
  syncLogs: new Map<string, SyncLogEntry>(),
  history: new Map<string, PublishHistoryEntry>(),
  meta: new Map<string, unknown>(),
  socialDrafts: new Map<string, SocialDraftRecord>(),
};

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ITEMS)) {
        const store = db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
        store.createIndex('by_type', 'type', { unique: false });
        store.createIndex('by_publishedAt', 'publishedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_LOGS)) {
        db.createObjectStore(STORE_SYNC_LOGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_SOCIAL_DRAFTS)) {
        db.createObjectStore(STORE_SOCIAL_DRAFTS, { keyPath: 'contentId' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        let requestResult: T;
        const req = executor(store);
        if (req) {
          req.onsuccess = () => {
            requestResult = req.result;
          };
          req.onerror = () => reject(req.error);
        }
        tx.oncomplete = () => {
          db.close();
          resolve(requestResult as T);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

export async function loadAllItems(): Promise<StoredContentItem[]> {
  if (!isIndexedDbAvailable()) {
    return Array.from(memoryFallback.items.values()).sort(
      (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
    );
  }
  const items = await runTx<StoredContentItem[]>(STORE_ITEMS, 'readonly', (store) =>
    store.getAll(),
  );
  return (items || []).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export async function saveItemsBatch(items: StoredContentItem[]): Promise<void> {
  if (!isIndexedDbAvailable()) {
    for (const item of items) {
      memoryFallback.items.set(item.id, item);
    }
    return;
  }
  await runTx<void>(STORE_ITEMS, 'readwrite', (store) => {
    for (const item of items) {
      store.put(item);
    }
  });
}

export async function saveSingleItem(item: StoredContentItem): Promise<void> {
  if (!isIndexedDbAvailable()) {
    memoryFallback.items.set(item.id, item);
    return;
  }
  await runTx<IDBValidKey>(STORE_ITEMS, 'readwrite', (store) => store.put(item));
}

export async function deleteItemsBySource(source: 'live' | 'demo'): Promise<void> {
  const all = await loadAllItems();
  const idsToDelete = all.filter((item) => item.dataSource === source).map((item) => item.id);
  if (idsToDelete.length === 0) return;

  if (!isIndexedDbAvailable()) {
    for (const id of idsToDelete) {
      memoryFallback.items.delete(id);
    }
    return;
  }

  await runTx<void>(STORE_ITEMS, 'readwrite', (store) => {
    for (const id of idsToDelete) {
      store.delete(id);
    }
  });
}

export async function loadSyncLogs(): Promise<SyncLogEntry[]> {
  if (!isIndexedDbAvailable()) {
    return Array.from(memoryFallback.syncLogs.values()).sort(
      (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt),
    );
  }
  const logs = await runTx<SyncLogEntry[]>(STORE_SYNC_LOGS, 'readonly', (store) =>
    store.getAll(),
  );
  return (logs || []).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

export async function appendSyncLog(entry: SyncLogEntry): Promise<void> {
  if (!isIndexedDbAvailable()) {
    memoryFallback.syncLogs.set(entry.id, entry);
    return;
  }
  await runTx<IDBValidKey>(STORE_SYNC_LOGS, 'readwrite', (store) => store.put(entry));
}

export async function loadPublishHistory(): Promise<PublishHistoryEntry[]> {
  if (!isIndexedDbAvailable()) {
    return Array.from(memoryFallback.history.values()).sort(
      (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
    );
  }
  const rows = await runTx<PublishHistoryEntry[]>(STORE_HISTORY, 'readonly', (store) =>
    store.getAll(),
  );
  return (rows || []).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

export async function appendPublishHistory(entry: PublishHistoryEntry): Promise<void> {
  if (!isIndexedDbAvailable()) {
    memoryFallback.history.set(entry.id, entry);
    return;
  }
  await runTx<IDBValidKey>(STORE_HISTORY, 'readwrite', (store) => store.put(entry));
}

export async function deletePublishHistoryBySource(source: 'live' | 'demo'): Promise<void> {
  const all = await loadPublishHistory();
  const ids = all.filter((entry) => entry.dataSource === source).map((entry) => entry.id);
  if (ids.length === 0) return;

  if (!isIndexedDbAvailable()) {
    for (const id of ids) {
      memoryFallback.history.delete(id);
    }
    return;
  }
  await runTx<void>(STORE_HISTORY, 'readwrite', (store) => {
    for (const id of ids) {
      store.delete(id);
    }
  });
}

export async function loadMetaState(): Promise<PersistedMetaState> {
  if (!isIndexedDbAvailable()) {
    return {
      lastSuccessfulSyncAt:
        (memoryFallback.meta.get('lastSuccessfulSyncAt') as string | null) ?? null,
      initialSyncCompleted: Boolean(memoryFallback.meta.get('initialSyncCompleted')),
      settings: {
        ...DEFAULT_SYNC_SETTINGS,
        ...((memoryFallback.meta.get('settings') as Partial<SyncSettings>) || {}),
      },
    };
  }

  const rows = await runTx<Array<{ key: string; value: unknown }>>(
    STORE_META,
    'readonly',
    (store) => store.getAll(),
  );

  const map = new Map<string, unknown>();
  for (const row of rows || []) {
    map.set(row.key, row.value);
  }

  return {
    lastSuccessfulSyncAt: (map.get('lastSuccessfulSyncAt') as string | null) ?? null,
    initialSyncCompleted: Boolean(map.get('initialSyncCompleted')),
    settings: {
      ...DEFAULT_SYNC_SETTINGS,
      ...((map.get('settings') as Partial<SyncSettings>) || {}),
    },
  };
}

export async function saveMetaValue(key: string, value: unknown): Promise<void> {
  if (!isIndexedDbAvailable()) {
    memoryFallback.meta.set(key, value);
    return;
  }
  await runTx<IDBValidKey>(STORE_META, 'readwrite', (store) => store.put({ key, value }));
}

export async function loadSocialDraft(
  contentId: string,
): Promise<SocialDraftRecord | null> {
  if (!isIndexedDbAvailable()) {
    return memoryFallback.socialDrafts.get(contentId) ?? null;
  }
  const record = await runTx<SocialDraftRecord | undefined>(
    STORE_SOCIAL_DRAFTS,
    'readonly',
    (store) => store.get(contentId),
  );
  return record ?? null;
}

export async function saveSocialDraft(record: SocialDraftRecord): Promise<void> {
  if (!isIndexedDbAvailable()) {
    memoryFallback.socialDrafts.set(record.contentId, record);
    return;
  }
  await runTx<IDBValidKey>(STORE_SOCIAL_DRAFTS, 'readwrite', (store) => store.put(record));
}

export async function clearAllLocalData(): Promise<void> {
  if (!isIndexedDbAvailable()) {
    memoryFallback.items.clear();
    memoryFallback.syncLogs.clear();
    memoryFallback.history.clear();
    memoryFallback.meta.clear();
    memoryFallback.socialDrafts.clear();
    return;
  }

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORE_ITEMS, STORE_SYNC_LOGS, STORE_HISTORY, STORE_META, STORE_SOCIAL_DRAFTS],
      'readwrite',
    );
    tx.objectStore(STORE_ITEMS).clear();
    tx.objectStore(STORE_SYNC_LOGS).clear();
    tx.objectStore(STORE_HISTORY).clear();
    tx.objectStore(STORE_META).clear();
    tx.objectStore(STORE_SOCIAL_DRAFTS).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
