export type ContentType = 'material' | 'news';
export type FeedFilterType = 'all' | ContentType;

export interface FeedBadges {
  class: string | null;
  lesson: string | null;
  topic: string | null;
}

export interface FeedUrls {
  canonical: string;
}

export interface FeedAsset {
  downloadUrl: string;
  fileName: string;
  mimeType: string;
}

export interface FeedItem {
  id: string;
  type: ContentType;
  slug: string;
  title: string;
  summary: string;
  publishedAt: string;
  updatedAt: string;
  badges: FeedBadges;
  urls: FeedUrls;
  asset: FeedAsset | null;
}

export interface FeedPagination {
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export interface FeedMeta {
  type: FeedFilterType;
  since: string | null;
  generatedAt: string;
}

export interface FeedResponse {
  items: FeedItem[];
  pagination: FeedPagination;
  meta: FeedMeta;
}

export type WorkflowStatus =
  | 'archived'
  | 'draft'
  | 'ready'
  | 'waiting_manual'
  | 'published'
  | 'error';

export type SocialPlatform = 'telegram' | 'instagram' | 'x' | 'whatsapp';

export type PlatformPublishStatus =
  | 'draft'
  | 'ready'
  | 'waiting_manual'
  | 'telegram_sent'
  | 'manual_completed'
  | 'unverified'
  | 'error';

export interface PlatformState {
  status: PlatformPublishStatus;
  updatedAt: string | null;
  messageId?: string | null;
  channelTitle?: string | null;
  transactionId?: string | null;
  errorMessage?: string | null;
}

export interface LocalFileFallback {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface StoredContentItem extends FeedItem {
  workflowStatus: WorkflowStatus;
  dataSource: 'live' | 'demo';
  revision: number;
  hasUnpublishedUpdate: boolean;
  firstSyncedAt: string;
  lastSyncedAt: string;
  lastUpdatedDetectedAt: string | null;
  platforms: Record<SocialPlatform, PlatformState>;
  localFallbackFile: LocalFileFallback | null;
}

export interface SyncLogEntry {
  id: string;
  startedAt: string;
  finishedAt: string;
  mode: 'initial' | 'incremental' | 'manual_full' | 'demo_seed';
  status: 'success' | 'error';
  pagesFetched: number;
  totalReceived: number;
  addedCount: number;
  updatedCount: number;
  archivedCount: number;
  skippedCount: number;
  httpStatus?: number;
  errorCode?: string;
  errorMessage?: string;
}

export interface PublishHistoryEntry {
  id: string;
  contentId: string;
  contentTitle: string;
  contentType: ContentType;
  platform: SocialPlatform;
  status: PlatformPublishStatus;
  timestamp: string;
  messageId?: string | null;
  channelInfo?: string | null;
  transactionId?: string | null;
  errorMessage?: string | null;
  note?: string;
  dataSource: 'live' | 'demo';
}

export interface SyncSettings {
  pageLimit: number;
  archiveInitialSync: boolean;
  defaultFeedType: FeedFilterType;
}

export interface ServerConfigStatus {
  feedUrlConfigured: boolean;
  feedHost: string;
  feedSecretConfigured: boolean;
  telegramBotConfigured: boolean;
  telegramChannelConfigured: boolean;
  bindHost: string;
  port: number;
  allowedAssetHosts: string[];
}

export interface ApiErrorPayload {
  ok: false;
  code:
    | 'CONFIG_MISSING'
    | 'UNAUTHORIZED'
    | 'BAD_REQUEST'
    | 'SERVICE_UNAVAILABLE'
    | 'UPSTREAM_ERROR'
    | 'NETWORK_ERROR'
    | 'INVALID_RESPONSE'
    | 'FORBIDDEN_HOST'
    | 'UNSUPPORTED_MEDIA'
    | 'FILE_TOO_LARGE'
    | 'OUTCOME_UNVERIFIED'
    | 'DUPLICATE_POST'
    | 'TELEGRAM_API_ERROR';
  httpStatus: number;
  message: string;
  details?: string;
}

export interface FeedSyncApiSuccess {
  ok: true;
  items: FeedItem[];
  pagesFetched: number;
  hasMore: boolean;
  nextCursor: string | null;
  meta: FeedMeta;
}

export interface ConnectionTestResult {
  ok: boolean;
  httpStatus: number;
  code?: ApiErrorPayload['code'];
  message: string;
  checkedAt: string;
  sampleCount?: number;
  generatedAt?: string | null;
  latencyMs?: number;
}

export interface TelegramConnectionTestResult {
  ok: boolean;
  httpStatus: number;
  code?: ApiErrorPayload['code'];
  message: string;
  checkedAt: string;
  latencyMs?: number;
  botConfigured: boolean;
  channelConfigured: boolean;
  bot?: {
    id: number;
    username: string;
    firstName: string;
  };
  channel?: {
    id: number;
    title: string;
    username: string | null;
    type: string;
  };
  permissions?: {
    memberStatus: string;
    isAdmin: boolean;
    canPostMessages: boolean;
  };
  steps: {
    getMe: 'passed' | 'failed' | 'skipped';
    getChat: 'passed' | 'failed' | 'skipped';
    getChatMember: 'passed' | 'failed' | 'skipped';
    canPostMessages: 'passed' | 'failed' | 'skipped';
  };
}

export interface TelegramSendResponse {
  ok: boolean;
  outcome: 'sent' | 'unverified' | 'duplicate' | 'error';
  httpStatus: number;
  code?: ApiErrorPayload['code'];
  message: string;
  transactionId: string;
  sentAt: string;
  messageId?: string | null;
  channelTitle?: string | null;
  channelUsername?: string | null;
}

export interface AssetInspectResult {
  ok: boolean;
  url?: string;
  host?: string;
  mimeType?: string;
  contentLength?: number | null;
  fileName?: string;
  message?: string;
  code?: ApiErrorPayload['code'];
}
