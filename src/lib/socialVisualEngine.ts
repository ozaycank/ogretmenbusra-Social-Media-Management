import type { FeedItem } from '../types/content';
import type { ResolvedPreviewAsset } from './filePreviewEngine';

export type VisualFormatId =
  | 'instagram_post'
  | 'instagram_story'
  | 'x_post'
  | 'telegram'
  | 'whatsapp';

export interface VisualFormatSpec {
  id: VisualFormatId;
  label: string;
  platformLabel: string;
  width: number;
  height: number;
  aspectDescription: string;
}

export const VISUAL_FORMAT_SPECS: Record<VisualFormatId, VisualFormatSpec> = {
  instagram_post: {
    id: 'instagram_post',
    label: 'Instagram Gönderisi',
    platformLabel: 'Instagram',
    width: 1080,
    height: 1350,
    aspectDescription: '4:5 Dikey · 1080×1350',
  },
  instagram_story: {
    id: 'instagram_story',
    label: 'Instagram Hikâyesi',
    platformLabel: 'Instagram Hikâye',
    width: 1080,
    height: 1920,
    aspectDescription: '9:16 Dikey · 1080×1920',
  },
  x_post: {
    id: 'x_post',
    label: 'X Yatay Görseli',
    platformLabel: 'X',
    width: 1200,
    height: 630,
    aspectDescription: 'Yatay · 1200×630',
  },
  telegram: {
    id: 'telegram',
    label: 'Telegram Görseli',
    platformLabel: 'Telegram',
    width: 1080,
    height: 1080,
    aspectDescription: 'Mobil Kare · 1080×1080',
  },
  whatsapp: {
    id: 'whatsapp',
    label: 'WhatsApp Görseli',
    platformLabel: 'WhatsApp',
    width: 1080,
    height: 1080,
    aspectDescription: 'Mobil Kare · 1080×1080',
  },
};

export interface RenderedSocialVisual {
  formatId: VisualFormatId;
  width: number;
  height: number;
  dataUrl: string;
  fileName: string;
}

export function buildVisualFileName(slug: string, formatId: VisualFormatId): string {
  const safeSlug = (slug || 'ogretmenbusra-icerik')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
  const spec = VISUAL_FORMAT_SPECS[formatId];
  return `${safeSlug || 'icerik'}-${formatId}-${spec.width}x${spec.height}.png`;
}

export function buildTurkishKickerText(item: FeedItem): string {
  const parts = [item.badges.class, item.badges.lesson, item.badges.topic].filter(
    (v): v is string => Boolean(v && v.trim()),
  );
  if (parts.length > 0) {
    return parts.join(' · ').toLocaleUpperCase('tr-TR');
  }
  return item.type === 'material' ? 'EĞİTİM MATERYALİ' : 'EĞİTİM HABERİ';
}

/**
 * Pure Turkish word-wrapping utility for Canvas 2D text measurement.
 */
export function wrapTextLines(
  text: string,
  maxWidth: number,
  maxLines: number,
  measureWidth: (candidate: string) => number,
): string[] {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned || maxLines <= 0) return [];

  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (measureWidth(candidate) <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        // Hard break overly long single token
        lines.push(word);
        current = '';
      }

      if (lines.length === maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = fitWithEllipsis(last, maxWidth, measureWidth);
        return lines;
      }
    }
  }

  if (current) {
    if (lines.length < maxLines) {
      lines.push(current);
    } else {
      lines[maxLines - 1] = fitWithEllipsis(lines[maxLines - 1], maxWidth, measureWidth);
    }
  }

  return lines;
}

function fitWithEllipsis(
  line: string,
  maxWidth: number,
  measureWidth: (s: string) => number,
): string {
  const trimmed = line.replace(/[.,;:\-–]+$/, '').trim();
  if (measureWidth(`${trimmed}…`) <= maxWidth) {
    return `${trimmed}…`;
  }
  let cut = trimmed;
  while (cut.length > 3 && measureWidth(`${cut}…`) > maxWidth) {
    cut = cut.slice(0, -1).trim();
  }
  return `${cut}…`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Önizleme görseli çizilemedi.'));
    img.src = dataUrl;
  });
}

function drawBrandHeader(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  compact = false,
): void {
  const iconSize = compact ? 38 : 44;

  // Brand emblem (deep teal academic square + clean open book glyph)
  ctx.save();
  drawRoundedRectPath(ctx, x, y, iconSize, iconSize, 10);
  ctx.fillStyle = '#0F766E';
  ctx.fill();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = compact ? 2.4 : 2.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const cx = x + iconSize / 2;
  const cy = y + iconSize / 2;
  const bw = iconSize * 0.28;
  const bh = iconSize * 0.22;
  ctx.beginPath();
  ctx.moveTo(cx, cy - bh * 0.6);
  ctx.lineTo(cx, cy + bh);
  ctx.moveTo(cx, cy - bh * 0.6);
  ctx.quadraticCurveTo(cx - bw * 0.5, cy - bh, cx - bw, cy - bh * 0.7);
  ctx.lineTo(cx - bw, cy + bh * 0.8);
  ctx.quadraticCurveTo(cx - bw * 0.5, cy + bh * 0.55, cx, cy + bh);
  ctx.moveTo(cx, cy - bh * 0.6);
  ctx.quadraticCurveTo(cx + bw * 0.5, cy - bh, cx + bw, cy - bh * 0.7);
  ctx.lineTo(cx + bw, cy + bh * 0.8);
  ctx.quadraticCurveTo(cx + bw * 0.5, cy + bh * 0.55, cx, cy + bh);
  ctx.stroke();
  ctx.restore();

  // Brand name
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 ${compact ? 24 : 28}px "Plus Jakarta Sans", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText('Büşra Öğretmen', x + iconSize + 14, y + iconSize / 2);

  // Domain on right
  ctx.fillStyle = '#0F766E';
  ctx.font = `600 ${compact ? 19 : 22}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'right';
  ctx.fillText('ogretmenbusra.com', x + width, y + iconSize / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawPreviewStage(
  ctx: CanvasRenderingContext2D,
  stageX: number,
  stageY: number,
  stageW: number,
  stageH: number,
  item: FeedItem,
  previewImg: HTMLImageElement | null,
  previewAsset: ResolvedPreviewAsset,
): void {
  // Subtle framed stage surface
  ctx.save();
  drawRoundedRectPath(ctx, stageX, stageY, stageW, stageH, 22);
  ctx.fillStyle = '#EAF1EF';
  ctx.fill();
  ctx.strokeStyle = '#D5E3DF';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  if (previewImg && previewImg.naturalWidth > 0 && previewImg.naturalHeight > 0) {
    const pad = previewAsset.isDocumentSheet ? 28 : 16;
    const innerX = stageX + pad;
    const innerY = stageY + pad;
    const innerW = stageW - pad * 2;
    const innerH = stageH - pad * 2;

    if (previewAsset.isDocumentSheet || previewAsset.sourceKind === 'og_fallback') {
      // Preserve full worksheet / OG card with zero text cropping
      const scale = Math.min(
        innerW / previewImg.naturalWidth,
        innerH / previewImg.naturalHeight,
      );
      const drawW = Math.round(previewImg.naturalWidth * scale);
      const drawH = Math.round(previewImg.naturalHeight * scale);
      const drawX = Math.round(innerX + (innerW - drawW) / 2);
      const drawY = Math.round(innerY + (innerH - drawH) / 2);

      // Soft paper shadow
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      drawRoundedRectPath(ctx, drawX, drawY, drawW, drawH, 12);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(ctx, drawX, drawY, drawW, drawH, 12);
      ctx.clip();
      ctx.drawImage(previewImg, drawX, drawY, drawW, drawH);
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(ctx, drawX, drawY, drawW, drawH, 12);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    } else {
      // News cover / photo: crisp cover crop inside rounded stage
      const scale = Math.max(
        innerW / previewImg.naturalWidth,
        innerH / previewImg.naturalHeight,
      );
      const drawW = previewImg.naturalWidth * scale;
      const drawH = previewImg.naturalHeight * scale;
      const drawX = innerX + (innerW - drawW) / 2;
      const drawY = innerY + (innerH - drawH) / 2;

      ctx.save();
      drawRoundedRectPath(ctx, innerX, innerY, innerW, innerH, 14);
      ctx.clip();
      ctx.drawImage(previewImg, drawX, drawY, drawW, drawH);
      ctx.restore();
    }
    return;
  }

  // Corporate branded fallback cover when no file or OG image is available
  const pad = 28;
  const cardX = stageX + pad;
  const cardY = stageY + pad;
  const cardW = stageW - pad * 2;
  const cardH = stageH - pad * 2;

  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.fillStyle = '#0F766E';
  ctx.fill();

  // Subtle decorative academic corner lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(cardX + 20, cardY + 20, cardW - 40, cardH - 40);

  ctx.fillStyle = '#CCFBF1';
  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.fillText(buildTurkishKickerText(item), cardX + 44, cardY + 72);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  const lines = wrapTextLines(item.title, cardW - 88, 4, (s) => ctx.measureText(s).width);
  let ly = cardY + 128;
  for (const line of lines) {
    ctx.fillText(line, cardX + 44, ly);
    ly += 44;
  }

  ctx.fillStyle = '#99F6E4';
  ctx.font = '500 20px "DM Sans", sans-serif';
  ctx.fillText('ogretmenbusra.com', cardX + 44, cardY + cardH - 42);
  ctx.restore();
}

function drawCanvasBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.fillStyle = '#F7FAF9';
  ctx.fillRect(0, 0, width, height);

  // Clean top brand accent bar
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, 0, width, 12);

  // Subtle warm editorial bottom border
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, height - 2, width, 2);
}

/**
 * Renders a real PNG visual for a specific social media platform format using HTML Canvas 2D.
 * Zero paid APIs, 100% real Turkish typography rendered natively.
 */
export async function renderPlatformVisualPng(
  item: FeedItem,
  previewAsset: ResolvedPreviewAsset,
  formatId: VisualFormatId,
): Promise<RenderedSocialVisual> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const spec = VISUAL_FORMAT_SPECS[formatId];
  const { width, height } = spec;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Görsel üretim için 2D Canvas başlatılamadı.');
  }

  let previewImg: HTMLImageElement | null = null;
  if (previewAsset.dataUrl) {
    try {
      previewImg = await loadImage(previewAsset.dataUrl);
    } catch {
      previewImg = null;
    }
  }

  drawCanvasBackground(ctx, width, height);
  const kicker = buildTurkishKickerText(item);
  const ctaText =
    item.type === 'material'
      ? 'Ücretsiz PDF ve etkinlikler · ogretmenbusra.com'
      : 'Güncel eğitim haberleri · ogretmenbusra.com';

  const isOgFallbackWithImage = previewAsset.sourceKind === 'og_fallback' && Boolean(previewImg);

  if (formatId === 'x_post' && isOgFallbackWithImage && previewImg) {
    // Existing /api/og card is already a crisp branded 1200x630 horizontal visual
    ctx.drawImage(previewImg, 0, 0, width, height);
  } else if (formatId === 'x_post') {
    // 1200 x 630 horizontal split layout: Left editorial typography, Right real preview
    const padX = 56;
    drawBrandHeader(ctx, padX, 40, width - padX * 2, true);

    const leftW = 570;
    const rightX = padX + leftW + 38;
    const rightW = width - rightX - padX;
    const stageY = 104;
    const stageH = height - stageY - 46;

    // Kicker
    ctx.fillStyle = '#0F766E';
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(kicker, padX, 142);

    // Title
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 38px "Plus Jakarta Sans", sans-serif';
    const titleLines = wrapTextLines(item.title, leftW, 3, (s) => ctx.measureText(s).width);
    let y = 196;
    for (const line of titleLines) {
      ctx.fillText(line, padX, y);
      y += 48;
    }

    // Summary
    if (item.summary) {
      y += 14;
      ctx.fillStyle = '#475569';
      ctx.font = '400 22px "DM Sans", sans-serif';
      const summaryLines = wrapTextLines(item.summary, leftW, 3, (s) => ctx.measureText(s).width);
      for (const line of summaryLines) {
        ctx.fillText(line, padX, y);
        y += 32;
      }
    }

    // Bottom editorial line
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(padX, height - 92, leftW, 1.5);
    ctx.fillStyle = '#0F766E';
    ctx.font = '600 19px "DM Sans", sans-serif';
    ctx.fillText(ctaText, padX, height - 56);

    drawPreviewStage(ctx, rightX, stageY, rightW, stageH, item, previewImg, previewAsset);
  } else if (formatId === 'instagram_story') {
    // 1080 x 1920 vertical Story layout with bottom safe Link Sticker zone
    const padX = 72;
    const contentW = width - padX * 2;
    drawBrandHeader(ctx, padX, 86, contentW, false);

    // Kicker
    ctx.fillStyle = '#0F766E';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(kicker, padX, 198);

    // Title
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 50px "Plus Jakarta Sans", sans-serif';
    const titleLines = wrapTextLines(item.title, contentW, 3, (s) => ctx.measureText(s).width);
    let y = 264;
    for (const line of titleLines) {
      ctx.fillText(line, padX, y);
      y += 62;
    }

    // Summary (skip redundant summary when OG fallback card already displays it)
    if (item.summary && !isOgFallbackWithImage) {
      y += 12;
      ctx.fillStyle = '#475569';
      ctx.font = '400 27px "DM Sans", sans-serif';
      const summaryLines = wrapTextLines(item.summary, contentW, 2, (s) => ctx.measureText(s).width);
      for (const line of summaryLines) {
        ctx.fillText(line, padX, y);
        y += 38;
      }
    }

    const stageY = Math.max(y + 34, 480);
    const linkZoneH = 220;
    const stageH = height - stageY - linkZoneH - 48;
    drawPreviewStage(ctx, padX, stageY, contentW, stageH, item, previewImg, previewAsset);

    // Bottom Link Sticker safe area cue
    const cueY = height - linkZoneH;
    ctx.save();
    drawRoundedRectPath(ctx, padX + 90, cueY + 24, contentW - 180, 96, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = '#0F766E';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#0F766E';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Bağlantıya Dokun · ogretmenbusra.com', width / 2, cueY + 80);
    ctx.textAlign = 'left';
    ctx.restore();
  } else if (formatId === 'instagram_post') {
    // 1080 x 1350 vertical 4:5 Post layout
    const padX = 64;
    const contentW = width - padX * 2;
    drawBrandHeader(ctx, padX, 52, contentW, false);

    ctx.fillStyle = '#0F766E';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(kicker, padX, 146);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
    const titleLines = wrapTextLines(item.title, contentW, 2, (s) => ctx.measureText(s).width);
    let y = 204;
    for (const line of titleLines) {
      ctx.fillText(line, padX, y);
      y += 54;
    }

    if (item.summary && !isOgFallbackWithImage) {
      y += 8;
      ctx.fillStyle = '#475569';
      ctx.font = '400 24px "DM Sans", sans-serif';
      const summaryLines = wrapTextLines(item.summary, contentW, 2, (s) => ctx.measureText(s).width);
      for (const line of summaryLines) {
        ctx.fillText(line, padX, y);
        y += 34;
      }
    }

    const stageY = Math.max(y + 24, isOgFallbackWithImage ? 330 : 384);
    const footerH = 92;
    const stageH = height - stageY - footerH;
    drawPreviewStage(ctx, padX, stageY, contentW, stageH, item, previewImg, previewAsset);

    ctx.fillStyle = '#0F766E';
    ctx.font = '600 22px "DM Sans", sans-serif';
    ctx.fillText(ctaText, padX, height - 38);
  } else {
    // 1080 x 1080 Mobile Square Card for Telegram & WhatsApp
    const padX = 58;
    const contentW = width - padX * 2;
    drawBrandHeader(ctx, padX, 46, contentW, false);

    ctx.fillStyle = '#0F766E';
    ctx.font = '700 19px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(kicker, padX, 134);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 38px "Plus Jakarta Sans", sans-serif';
    const titleLines = wrapTextLines(item.title, contentW, 2, (s) => ctx.measureText(s).width);
    let y = 186;
    for (const line of titleLines) {
      ctx.fillText(line, padX, y);
      y += 48;
    }

    if (item.summary && !isOgFallbackWithImage) {
      y += 6;
      ctx.fillStyle = '#475569';
      ctx.font = '400 21px "DM Sans", sans-serif';
      const summaryLines = wrapTextLines(item.summary, contentW, 1, (s) => ctx.measureText(s).width);
      for (const line of summaryLines) {
        ctx.fillText(line, padX, y);
        y += 28;
      }
    }

    const stageY = Math.max(y + 18, isOgFallbackWithImage ? 290 : 326);
    const footerH = 82;
    const stageH = height - stageY - footerH;
    drawPreviewStage(ctx, padX, stageY, contentW, stageH, item, previewImg, previewAsset);

    const channelNote =
      formatId === 'telegram'
        ? 'Telegram Kanalı · ogretmenbusra.com'
        : 'WhatsApp Paylaşımı · ogretmenbusra.com';
    ctx.fillStyle = '#0F766E';
    ctx.font = '600 21px "DM Sans", sans-serif';
    ctx.fillText(channelNote, padX, height - 34);
  }

  return {
    formatId,
    width,
    height,
    dataUrl: canvas.toDataURL('image/png'),
    fileName: buildVisualFileName(item.slug, formatId),
  };
}

export async function renderAllPlatformVisuals(
  item: FeedItem,
  previewAsset: ResolvedPreviewAsset,
): Promise<Record<VisualFormatId, RenderedSocialVisual>> {
  const formatIds: VisualFormatId[] = [
    'instagram_post',
    'instagram_story',
    'x_post',
    'telegram',
    'whatsapp',
  ];

  const entries = await Promise.all(
    formatIds.map(async (id) => [id, await renderPlatformVisualPng(item, previewAsset, id)] as const),
  );

  return Object.fromEntries(entries) as Record<VisualFormatId, RenderedSocialVisual>;
}
