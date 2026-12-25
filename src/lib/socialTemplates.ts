import type { FeedItem, SocialPlatform } from '../types/content';
import { buildPlatformUtmUrl } from './utm';

export const X_MAX_CHARS = 280;

export interface GeneratedPlatformCopy {
  telegram: string;
  instagram: string;
  instagramStory: string;
  x: string;
  whatsapp: string;
  utmUrls: Record<SocialPlatform, string>;
}

function toTurkishHashtagToken(raw: string): string {
  const map: Record<string, string> = {
    ç: 'c',
    Ç: 'c',
    ğ: 'g',
    Ğ: 'g',
    ı: 'i',
    İ: 'i',
    I: 'i',
    ö: 'o',
    Ö: 'o',
    ş: 's',
    Ş: 's',
    ü: 'u',
    Ü: 'u',
  };

  const ascii = raw
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

  return ascii;
}

function buildContextLabel(item: FeedItem): string {
  const parts = [item.badges.class, item.badges.lesson, item.badges.topic].filter(
    (v): v is string => Boolean(v && v.trim()),
  );
  if (parts.length > 0) {
    return parts.join(' · ');
  }
  return item.type === 'material' ? 'Eğitim Materyali' : 'Eğitim Haberi';
}

function buildHashtags(item: FeedItem, maxCount = 6): string[] {
  const tags: string[] = [];
  const add = (tag: string) => {
    const clean = toTurkishHashtagToken(tag);
    if (!clean || clean.length < 2) return;
    const formatted = `#${clean}`;
    if (!tags.includes(formatted)) {
      tags.push(formatted);
    }
  };

  add('ogretmenbusra');
  if (item.badges.class) add(item.badges.class);
  if (item.badges.lesson) add(item.badges.lesson);
  if (item.badges.topic) add(item.badges.topic);

  if (item.type === 'material') {
    add('ilkokul');
    add('etkinlik');
    add('calismakagidi');
  } else {
    add('egitimhaberleri');
    add('ogretmen');
    add('meb');
  }

  return tags.slice(0, maxCount);
}

function cleanText(text: string | null | undefined): string {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function truncateTurkish(text: string, maxLen: number): string {
  if (maxLen <= 0) return '';
  if (text.length <= maxLen) return text;
  if (maxLen <= 1) return '…';
  const sliced = text.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > maxLen * 0.55 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:\-–]+$/, '').trim()}…`;
}

/**
 * Generates an X post guaranteed to stay strictly within 280 characters
 * (using full character length so even plain-character counters pass <= 280).
 */
export function buildXPostText(item: FeedItem, utmUrl: string): string {
  const title = cleanText(item.title);
  const summary = cleanText(item.summary);
  const contextParts = [item.badges.class, item.badges.lesson].filter(Boolean);
  const prefix =
    item.type === 'material'
      ? contextParts.length > 0
        ? `Yeni Materyal (${contextParts.join(' · ')}): `
        : 'Yeni Materyal: '
      : 'Eğitim Haberi: ';

  const shortTags = buildHashtags(item, 2).join(' ');
  const footer = shortTags ? `\n\n${shortTags}\n${utmUrl}` : `\n\n${utmUrl}`;
  const availableBody = X_MAX_CHARS - footer.length;

  if (availableBody <= 20) {
    // Extreme fallback if URL itself is unusually long
    const minFooter = `\n${utmUrl}`;
    const bodyBudget = Math.max(0, X_MAX_CHARS - minFooter.length);
    return `${truncateTurkish(title, bodyBudget)}${minFooter}`.slice(0, X_MAX_CHARS);
  }

  const combined =
    summary && summary.toLowerCase() !== title.toLowerCase()
      ? `${prefix}${title} — ${summary}`
      : `${prefix}${title}`;

  const body = truncateTurkish(combined, availableBody);
  const finalPost = `${body}${footer}`;

  if (finalPost.length <= X_MAX_CHARS) {
    return finalPost;
  }

  // Final safety trim preserving URL intact
  const minFooter = `\n${utmUrl}`;
  const safeBodyLen = Math.max(0, X_MAX_CHARS - minFooter.length);
  return `${truncateTurkish(`${prefix}${title}`, safeBodyLen)}${minFooter}`;
}

export function generatePlatformTemplates(item: FeedItem): GeneratedPlatformCopy {
  const title = cleanText(item.title);
  const summary = cleanText(item.summary);
  const context = buildContextLabel(item);

  const compactXSlug =
    item.slug.length > 36 ? item.slug.slice(0, 36).replace(/-+$/, '') || item.slug.slice(0, 36) : item.slug;

  const utmUrls: Record<SocialPlatform, string> = {
    telegram: buildPlatformUtmUrl({
      canonicalUrl: item.urls.canonical,
      platform: 'telegram',
      contentType: item.type,
      slug: item.slug,
    }),
    instagram: buildPlatformUtmUrl({
      canonicalUrl: item.urls.canonical,
      platform: 'instagram',
      contentType: item.type,
      slug: item.slug,
    }),
    x: buildPlatformUtmUrl({
      canonicalUrl: item.urls.canonical,
      platform: 'x',
      contentType: item.type,
      slug: compactXSlug,
    }),
    whatsapp: buildPlatformUtmUrl({
      canonicalUrl: item.urls.canonical,
      platform: 'whatsapp',
      contentType: item.type,
      slug: item.slug,
    }),
  };

  // 1. Telegram: Başlık, kısa açıklama, CTA ve tıklanabilir içerik bağlantısı (<= 1024 karakter)
  const ctaLine =
    item.type === 'material'
      ? '⬇️ Ücretsiz incelemek ve indirmek için hemen tıklayın:'
      : '🔎 Haberin tüm detaylarını okumak için tıklayın:';
  const telegramHeader = `${item.type === 'material' ? `📚 ${title}` : `🗞️ ${title}`}\n${context}`;
  const telegramFooter = `\n\n${ctaLine}\n${utmUrls.telegram}`;
  const telegramMaxSummary = Math.max(0, 1024 - telegramHeader.length - telegramFooter.length - 2);
  let telegram: string;
  if (summary && telegramMaxSummary > 24) {
    telegram = `${telegramHeader}\n\n${truncateTurkish(summary, telegramMaxSummary)}${telegramFooter}`;
  } else {
    telegram = `${telegramHeader}${telegramFooter}`;
  }
  if (telegram.length > 1024) {
    const fallbackBudget = Math.max(0, 1024 - telegramFooter.length);
    telegram = `${truncateTurkish(telegramHeader, fallbackBudget)}${telegramFooter}`.slice(0, 1024);
  }

  // 2. Instagram: Açıklama, hikâye / profil yönlendirmesi ve Türkçe hashtagler
  const igTags = buildHashtags(item, 6).join(' ');
  const igLines: string[] = [
    item.type === 'material'
      ? `Yeni çalışma hazır: ${title}`
      : `Gündemden önemli gelişme: ${title}`,
    `(${context})`,
  ];
  if (summary) {
    igLines.push('', summary);
  }
  igLines.push(
    '',
    item.type === 'material'
      ? 'Dosyaya ücretsiz ulaşmak için hikâyemizdeki bağlantıya dokunabilir ya da profildeki ogretmenbusra.com bağlantısından materyali indirebilirsiniz.'
      : 'Detayların tamamı için hikâyemizdeki bağlantıya dokunabilir veya ogretmenbusra.com adresini ziyaret edebilirsiniz.',
    '',
    igTags,
  );
  const instagram = igLines.join('\n');

  // 2b. Instagram Hikâye kısa açıklaması
  const instagramStory =
    item.type === 'material'
      ? `${title}\n${context}\n\nDosyayı ücretsiz indirmek için aşağıdaki bağlantıya dokunun.`
      : `${title}\n\nHaberin detayları için aşağıdaki bağlantıya dokunun.`;

  // 3. X: 280 karakter sınırına uygun kısa gönderi
  const x = buildXPostText(item, utmUrls.x);

  // 4. WhatsApp: Kısa, samimi ve bağlantı içeren mesaj
  const waLines: string[] = [
    item.type === 'material'
      ? `Merhaba meslektaşlarım, yeni bir içerik paylaştım: *${title}*`
      : `Merhaba, önemli bir eğitim haberini sizinle paylaşmak istedim: *${title}*`,
  ];
  if (summary) {
    waLines.push('', truncateTurkish(summary, 180));
  }
  waLines.push(
    '',
    item.type === 'material'
      ? `Sınıfınızda hemen kullanmak için buradan ücretsiz indirebilirsiniz:\n${utmUrls.whatsapp}`
      : `Detayları buradan okuyabilirsiniz:\n${utmUrls.whatsapp}`,
  );
  const whatsapp = waLines.join('\n');

  return {
    telegram,
    instagram,
    instagramStory,
    x,
    whatsapp,
    utmUrls,
  };
}
