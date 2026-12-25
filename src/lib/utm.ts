import type { ContentType, SocialPlatform } from '../types/content';

export interface BuildUtmUrlInput {
  canonicalUrl: string;
  platform: SocialPlatform;
  contentType: ContentType;
  slug: string;
}

/**
 * Safely appends platform-specific UTM parameters to an item's canonical HTTPS URL
 * without mutating or inventing undocumented API fields.
 */
export function buildPlatformUtmUrl(input: BuildUtmUrlInput): string {
  const raw = (input.canonicalUrl || '').trim();
  if (!raw) {
    return 'https://ogretmenbusra.com';
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return 'https://ogretmenbusra.com';
  }

  if (parsed.protocol !== 'https:') {
    return 'https://ogretmenbusra.com';
  }

  parsed.searchParams.set('utm_source', input.platform);
  parsed.searchParams.set('utm_medium', 'social');
  parsed.searchParams.set('utm_campaign', input.contentType);
  parsed.searchParams.set('utm_content', (input.slug || 'icerik').trim());

  return parsed.toString();
}

/**
 * Builds the official X (Twitter) Web Intent share URL for manual posting.
 */
export function buildXIntentUrl(text: string): string {
  const intent = new URL('https://x.com/intent/post');
  intent.searchParams.set('text', text);
  return intent.toString();
}
