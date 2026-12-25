import type {
  ApiErrorPayload,
  AssetInspectResult,
  ConnectionTestResult,
  FeedFilterType,
  FeedSyncApiSuccess,
  ServerConfigStatus,
} from '../types/content';

export async function fetchServerConfigStatus(): Promise<ServerConfigStatus> {
  const response = await fetch('/api/config/status', {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error('Sunucu yapılandırma durumu okunamadı.');
  }
  return (await response.json()) as ServerConfigStatus;
}

export async function runLiveConnectionTest(): Promise<ConnectionTestResult> {
  const response = await fetch('/api/feed/test', {
    headers: { Accept: 'application/json' },
  });
  const data = (await response.json()) as ConnectionTestResult;
  return data;
}

export async function fetchSyncedFeedFromServer(options: {
  type: FeedFilterType;
  limit: number;
  since?: string | null;
  cursor?: string | null;
  fetchAll: boolean;
}): Promise<FeedSyncApiSuccess | ApiErrorPayload> {
  const query = new URLSearchParams();
  query.set('type', options.type);
  query.set('limit', String(options.limit));
  query.set('fetchAll', options.fetchAll ? 'true' : 'false');
  if (options.since) {
    query.set('since', options.since);
  }
  if (options.cursor) {
    query.set('cursor', options.cursor);
  }

  const response = await fetch(`/api/feed?${query.toString()}`, {
    headers: { Accept: 'application/json' },
  });

  const payload = (await response.json()) as FeedSyncApiSuccess | ApiErrorPayload;
  return payload;
}

export async function inspectAssetViaProxy(downloadUrl: string): Promise<AssetInspectResult> {
  const query = new URLSearchParams({ url: downloadUrl });
  const response = await fetch(`/api/assets/inspect?${query.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  return (await response.json()) as AssetInspectResult;
}

export function buildSafeProxyDownloadUrl(
  downloadUrl: string,
  fileName?: string,
  download = true,
): string {
  const query = new URLSearchParams({
    url: downloadUrl,
    download: download ? '1' : '0',
  });
  if (fileName) {
    query.set('fileName', fileName);
  }
  return `/api/assets/proxy?${query.toString()}`;
}

export function buildOgFallbackUrl(type: 'material' | 'news', slug: string): string {
  const query = new URLSearchParams({ type, slug });
  return `/api/assets/og?${query.toString()}`;
}

export async function runTelegramConnectionTest(): Promise<
  import('../types/content').TelegramConnectionTestResult
> {
  const response = await fetch('/api/telegram/test', {
    headers: { Accept: 'application/json' },
  });
  return (await response.json()) as import('../types/content').TelegramConnectionTestResult;
}

export async function sendTelegramPostToServer(payload: {
  photoBlob: Blob;
  photoFileName: string;
  caption: string;
  buttonText: string;
  buttonUrl: string;
  transactionId: string;
  forceResend?: boolean;
}): Promise<import('../types/content').TelegramSendResponse> {
  const formData = new FormData();
  formData.append('photo', payload.photoBlob, payload.photoFileName);
  formData.append('caption', payload.caption);
  formData.append('buttonText', payload.buttonText);
  formData.append('buttonUrl', payload.buttonUrl);
  formData.append('transactionId', payload.transactionId);
  if (payload.forceResend) {
    formData.append('forceResend', 'true');
  }

  const response = await fetch('/api/telegram/send', {
    method: 'POST',
    body: formData,
    headers: {
      Accept: 'application/json',
    },
  });

  return (await response.json()) as import('../types/content').TelegramSendResponse;
}
