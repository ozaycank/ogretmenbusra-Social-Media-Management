import JSZip from 'jszip';
import * as mammothBrowser from 'mammoth/mammoth.browser';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { FeedItem } from '../types/content';
import { buildOgFallbackUrl, buildSafeProxyDownloadUrl } from './apiClient';
import {
  inspectZipEntries,
  MAX_ZIP_SINGLE_ENTRY_BYTES,
  type RawZipEntryMetadata,
  type SafeZipEntryCandidate,
} from './zipSecurity';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_PREVIEW_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export type PreviewSourceKind =
  | 'pdf_page1'
  | 'direct_image'
  | 'docx_page1'
  | 'zip_entry'
  | 'og_fallback'
  | 'corporate_fallback';

export interface ResolvedPreviewAsset {
  sourceKind: PreviewSourceKind;
  sourceLabel: string;
  dataUrl: string | null;
  width: number;
  height: number;
  isDocumentSheet: boolean;
  fileName: string | null;
  pageCount?: number;
  zipEntries?: SafeZipEntryCandidate[];
  selectedZipEntryPath?: string | null;
  warningMessage?: string | null;
}

export interface PreviewLoadOptions {
  localFile?: File | null;
  selectedZipEntryPath?: string | null;
}

function getFileExtension(name: string): string {
  const lower = (name || '').toLowerCase().trim();
  const idx = lower.lastIndexOf('.');
  return idx >= 0 ? lower.slice(idx) : '';
}

function detectFileKind(
  fileName: string,
  mimeType: string,
): 'pdf' | 'image' | 'docx' | 'zip' | 'unsupported' {
  const mime = (mimeType || '').split(';')[0].trim().toLowerCase();
  const ext = getFileExtension(fileName);

  if (mime === 'application/pdf' || ext === '.pdf') return 'pdf';
  if (
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/png' ||
    mime === 'image/webp' ||
    ext === '.jpg' ||
    ext === '.jpeg' ||
    ext === '.png' ||
    ext === '.webp'
  ) {
    return 'image';
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === '.docx'
  ) {
    return 'docx';
  }
  if (
    mime === 'application/zip' ||
    mime === 'application/x-zip-compressed' ||
    mime === 'multipart/x-zip' ||
    ext === '.zip'
  ) {
    return 'zip';
  }
  return 'unsupported';
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Görsel çözümlenemedi.'));
    img.src = src;
  });
}

async function renderPdfPage1(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<ResolvedPreviewAsset> {
  const dataCopy = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  const pdf = await loadingTask.promise;

  try {
    const page = await pdf.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetWidth = 1240;
    const scale = Math.min(2.6, Math.max(1.2, targetWidth / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Tarayıcı 2D Canvas bağlamı oluşturulamadı.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    const dataUrl = canvas.toDataURL('image/png');
    return {
      sourceKind: 'pdf_page1',
      sourceLabel: `PDF 1. Sayfa (${pdf.numPages} sayfa)`,
      dataUrl,
      width: canvas.width,
      height: canvas.height,
      isDocumentSheet: true,
      fileName,
      pageCount: pdf.numPages,
    };
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}

async function renderImageBuffer(
  buffer: ArrayBuffer,
  mimeType: string,
  fileName: string,
  isMaterial: boolean,
): Promise<ResolvedPreviewAsset> {
  const safeMime = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';
  const blob = new Blob([buffer], { type: safeMime });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await loadHtmlImage(objectUrl);
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 600) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas bağlamı oluşturulamadı.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    return {
      sourceKind: 'direct_image',
      sourceLabel: isMaterial ? 'Orijinal Materyal Görseli' : 'Haber Kapak Görseli',
      dataUrl: canvas.toDataURL('image/png'),
      width,
      height,
      isDocumentSheet: isMaterial && height >= width * 1.15,
      fileName,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface DocxRenderBlock {
  type: 'heading' | 'paragraph' | 'listItem' | 'tableRow' | 'image';
  text?: string;
  cells?: string[];
  imageSrc?: string;
  level?: number;
}

function wrapTextForDocx(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function extractDocxBlocks(buffer: ArrayBuffer): Promise<DocxRenderBlock[]> {
  const blocks: DocxRenderBlock[] = [];

  try {
    const result = await mammothBrowser.convertToHtml({ arrayBuffer: buffer.slice(0) });
    const parser = new DOMParser();
    const doc = parser.parseFromString(result.value, 'text/html');

    const walk = (node: Element) => {
      for (const child of Array.from(node.children)) {
        const tag = child.tagName.toLowerCase();
        if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
          const text = (child.textContent || '').replace(/\s+/g, ' ').trim();
          if (text) {
            blocks.push({ type: 'heading', text, level: Number(tag.slice(1)) });
          }
        } else if (tag === 'p') {
          const imgs = Array.from(child.querySelectorAll('img'));
          for (const img of imgs) {
            const src = img.getAttribute('src');
            if (src && src.startsWith('data:image/')) {
              blocks.push({ type: 'image', imageSrc: src });
            }
          }
          const text = (child.textContent || '').replace(/\s+/g, ' ').trim();
          if (text) {
            blocks.push({ type: 'paragraph', text });
          }
        } else if (tag === 'ul' || tag === 'ol') {
          for (const li of Array.from(child.querySelectorAll(':scope > li'))) {
            const text = (li.textContent || '').replace(/\s+/g, ' ').trim();
            if (text) {
              blocks.push({ type: 'listItem', text });
            }
          }
        } else if (tag === 'table') {
          for (const tr of Array.from(child.querySelectorAll('tr')).slice(0, 12)) {
            const cells = Array.from(tr.querySelectorAll('th, td'))
              .map((cell) => (cell.textContent || '').replace(/\s+/g, ' ').trim())
              .filter(Boolean);
            if (cells.length > 0) {
              blocks.push({ type: 'tableRow', cells });
            }
          }
        } else {
          walk(child);
        }
      }
    };

    walk(doc.body);
  } catch {
    // Fallback: extract paragraphs directly from word/document.xml via JSZip
    const zip = await JSZip.loadAsync(buffer.slice(0));
    const xmlFile = zip.file('word/document.xml');
    if (!xmlFile) {
      throw new Error('DOCX dosyası geçerli Word belgesi yapısı içermiyor.');
    }
    const xmlText = await xmlFile.async('string');
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
    const paragraphs = Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'));
    for (const p of paragraphs) {
      const texts = Array.from(p.getElementsByTagNameNS('*', 't'))
        .map((t) => t.textContent || '')
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (texts) {
        blocks.push({ type: blocks.length === 0 ? 'heading' : 'paragraph', text: texts, level: 1 });
      }
    }
  }

  return blocks;
}

async function renderDocxPage1(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<ResolvedPreviewAsset> {
  const blocks = await extractDocxBlocks(buffer);
  if (blocks.length === 0) {
    throw new Error('DOCX dosyasında önizlenebilir metin veya görsel bulunamadı.');
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const width = 840;
  const height = 1188; // A4 ratio
  const marginX = 68;
  const maxWidth = width - marginX * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('DOCX Canvas bağlamı oluşturulamadı.');

  // Crisp A4 white sheet
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle top document rule
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(marginX, 46, maxWidth, 4);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  ctx.fillText(fileName, marginX, 74);

  let y = 118;
  const bottomLimit = height - 68;

  for (const block of blocks) {
    if (y > bottomLimit) break;

    if (block.type === 'heading' && block.text) {
      const size = block.level === 1 ? 26 : 21;
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 ${size}px "Plus Jakarta Sans", sans-serif`;
      const lines = wrapTextForDocx(ctx, block.text, maxWidth);
      for (const line of lines) {
        if (y > bottomLimit) break;
        ctx.fillText(line, marginX, y);
        y += size + 10;
      }
      y += 10;
    } else if (block.type === 'paragraph' && block.text) {
      ctx.fillStyle = '#1E293B';
      ctx.font = '400 18px "DM Sans", sans-serif';
      const lines = wrapTextForDocx(ctx, block.text, maxWidth);
      for (const line of lines) {
        if (y > bottomLimit) break;
        ctx.fillText(line, marginX, y);
        y += 28;
      }
      y += 12;
    } else if (block.type === 'listItem' && block.text) {
      ctx.fillStyle = '#1E293B';
      ctx.font = '400 17px "DM Sans", sans-serif';
      const lines = wrapTextForDocx(ctx, block.text, maxWidth - 24);
      lines.forEach((line, idx) => {
        if (y > bottomLimit) return;
        if (idx === 0) {
          ctx.fillStyle = '#0F766E';
          ctx.fillText('•', marginX + 4, y);
          ctx.fillStyle = '#1E293B';
        }
        ctx.fillText(line, marginX + 24, y);
        y += 26;
      });
      y += 6;
    } else if (block.type === 'tableRow' && block.cells && block.cells.length > 0) {
      const colCount = Math.min(block.cells.length, 4);
      const colW = maxWidth / colCount;
      const rowHeight = 36;
      if (y + rowHeight > bottomLimit) break;

      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      ctx.strokeRect(marginX, y - 22, maxWidth, rowHeight);

      ctx.fillStyle = '#0F172A';
      ctx.font = '500 15px "DM Sans", sans-serif';
      for (let i = 0; i < colCount; i += 1) {
        if (i > 0) {
          ctx.beginPath();
          ctx.moveTo(marginX + i * colW, y - 22);
          ctx.lineTo(marginX + i * colW, y - 22 + rowHeight);
          ctx.stroke();
        }
        const cellText = (block.cells[i] || '').slice(0, 28);
        ctx.fillText(cellText, marginX + i * colW + 10, y);
      }
      y += rowHeight + 4;
    } else if (block.type === 'image' && block.imageSrc) {
      try {
        const img = await loadHtmlImage(block.imageSrc);
        const availH = Math.min(260, bottomLimit - y);
        if (availH > 70) {
          const ratio = Math.min(
            maxWidth / Math.max(1, img.naturalWidth),
            availH / Math.max(1, img.naturalHeight),
          );
          const drawW = Math.round(img.naturalWidth * ratio);
          const drawH = Math.round(img.naturalHeight * ratio);
          ctx.drawImage(img, marginX, y, drawW, drawH);
          y += drawH + 18;
        }
      } catch {
        // Ignore broken inline DOCX image and continue rendering text
      }
    }
  }

  return {
    sourceKind: 'docx_page1',
    sourceLabel: 'DOCX 1. Sayfa Önizlemesi',
    dataUrl: canvas.toDataURL('image/png'),
    width,
    height,
    isDocumentSheet: true,
    fileName,
  };
}

async function renderZipBuffer(
  buffer: ArrayBuffer,
  zipFileName: string,
  isMaterial: boolean,
  requestedEntryPath?: string | null,
): Promise<ResolvedPreviewAsset> {
  const zip = await JSZip.loadAsync(buffer.slice(0));

  const rawEntries: RawZipEntryMetadata[] = [];
  zip.forEach((relativePath, zipEntry) => {
    const internalData = (
      zipEntry as unknown as {
        _data?: { uncompressedSize?: number; compressedSize?: number };
      }
    )._data;

    rawEntries.push({
      name: relativePath,
      dir: zipEntry.dir,
      uncompressedSize: internalData?.uncompressedSize ?? 0,
      compressedSize: internalData?.compressedSize ?? 0,
    });
  });

  const inspection = inspectZipEntries(rawEntries);
  if (!inspection.ok) {
    throw new Error(inspection.errorMessage || 'ZIP güvenlik denetimi başarısız oldu.');
  }

  if (inspection.entries.length === 0) {
    throw new Error(
      'ZIP arşivi içinde önizlenebilir PDF, JPG, JPEG, PNG, WEBP veya DOCX dosyası bulunamadı.',
    );
  }

  const chosen =
    (requestedEntryPath
      ? inspection.entries.find((e) => e.path === requestedEntryPath)
      : null) || inspection.entries[0];

  const entryObj = zip.file(chosen.path);
  if (!entryObj) {
    throw new Error('Seçilen ZIP içeriği okunamadı.');
  }

  const entryBuffer = await entryObj.async('arraybuffer');
  if (entryBuffer.byteLength > MAX_ZIP_SINGLE_ENTRY_BYTES) {
    throw new Error(`ZIP içindeki "${chosen.fileName}" dosyası 25 MB sınırını aşıyor.`);
  }

  let innerPreview: ResolvedPreviewAsset;
  if (chosen.kind === 'pdf') {
    innerPreview = await renderPdfPage1(entryBuffer, chosen.fileName);
  } else if (chosen.kind === 'image') {
    const extMimeMap: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    };
    innerPreview = await renderImageBuffer(
      entryBuffer,
      extMimeMap[chosen.extension] || 'image/jpeg',
      chosen.fileName,
      isMaterial,
    );
  } else {
    innerPreview = await renderDocxPage1(entryBuffer, chosen.fileName);
  }

  return {
    ...innerPreview,
    sourceKind: 'zip_entry',
    sourceLabel: `ZIP İçeriği: ${chosen.fileName}`,
    fileName: `${zipFileName} → ${chosen.fileName}`,
    zipEntries: inspection.entries,
    selectedZipEntryPath: chosen.path,
  };
}

async function tryLoadOgFallback(item: FeedItem): Promise<ResolvedPreviewAsset | null> {
  try {
    const ogUrl = buildOgFallbackUrl(item.type, item.slug);
    const response = await fetch(ogUrl);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) return null;

    const buffer = await blob.arrayBuffer();
    const rendered = await renderImageBuffer(buffer, blob.type, `${item.slug}-og.png`, false);
    return {
      ...rendered,
      sourceKind: 'og_fallback',
      sourceLabel: 'OG Yedek Kapak (1200×630 PNG)',
      isDocumentSheet: false,
    };
  } catch {
    return null;
  }
}

async function renderBufferByType(
  buffer: ArrayBuffer,
  fileName: string,
  mimeType: string,
  isMaterial: boolean,
  selectedZipEntryPath?: string | null,
): Promise<ResolvedPreviewAsset> {
  if (buffer.byteLength === 0) {
    throw new Error('Dosya içeriği boş.');
  }
  if (buffer.byteLength > MAX_PREVIEW_FILE_BYTES) {
    throw new Error('Dosya boyutu 25 MB sınırını aşıyor.');
  }

  const kind = detectFileKind(fileName, mimeType);
  if (kind === 'pdf') {
    return renderPdfPage1(buffer, fileName);
  }
  if (kind === 'image') {
    return renderImageBuffer(buffer, mimeType, fileName, isMaterial);
  }
  if (kind === 'docx') {
    return renderDocxPage1(buffer, fileName);
  }
  if (kind === 'zip') {
    return renderZipBuffer(buffer, fileName, isMaterial, selectedZipEntryPath);
  }

  throw new Error(
    `Desteklenmeyen dosya türü (${fileName}). PDF, JPG, JPEG, PNG, WEBP, DOCX veya ZIP bekleniyor.`,
  );
}

/**
 * Loads and renders the real preview for a content item:
 * 1. Local file override if selected by the user.
 * 2. Remote asset fetched via our secure Phase 1 /api/assets/proxy route.
 * 3. Backup 1200x630 PNG from /api/assets/og?type=...&slug=...
 * 4. Branded corporate cover fallback (never fails with a broken image).
 */
export async function resolveItemPreviewAsset(
  item: FeedItem,
  options: PreviewLoadOptions = {},
): Promise<ResolvedPreviewAsset> {
  const isMaterial = item.type === 'material';
  let warningMessage: string | null = null;

  // Path 1: Explicit local file upload / test file
  if (options.localFile) {
    try {
      const buffer = await options.localFile.arrayBuffer();
      return await renderBufferByType(
        buffer,
        options.localFile.name,
        options.localFile.type,
        isMaterial,
        options.selectedZipEntryPath,
      );
    } catch (err) {
      warningMessage =
        err instanceof Error
          ? err.message
          : 'Seçilen yerel dosya işlenemedi; yedek kapak kullanılıyor.';
    }
  }

  // Path 2: Remote feed asset via secure server proxy
  if (!options.localFile && item.asset?.downloadUrl) {
    try {
      const proxyUrl = buildSafeProxyDownloadUrl(
        item.asset.downloadUrl,
        item.asset.fileName,
        false,
      );
      const response = await fetch(proxyUrl);
      if (!response.ok) {
        let serverMessage = `Dosya sunucudan alınamadı (HTTP ${response.status}).`;
        try {
          const errJson = (await response.json()) as { message?: string };
          if (errJson?.message) serverMessage = errJson.message;
        } catch {
          // Keep default message
        }
        throw new Error(serverMessage);
      }

      const contentType = response.headers.get('content-type') || item.asset.mimeType;
      const buffer = await response.arrayBuffer();
      return await renderBufferByType(
        buffer,
        item.asset.fileName,
        contentType,
        isMaterial,
        options.selectedZipEntryPath,
      );
    } catch (err) {
      warningMessage =
        err instanceof Error
          ? `${err.message} Yedek kapak devrede.`
          : 'Orijinal dosya önizlemesi oluşturulamadı; yedek kapak devrede.';
    }
  }

  // Path 3: OG 1200x630 PNG backup service
  const ogFallback = await tryLoadOgFallback(item);
  if (ogFallback) {
    return {
      ...ogFallback,
      warningMessage,
    };
  }

  // Path 4: Branded corporate cover (rendered natively in Canvas)
  return {
    sourceKind: 'corporate_fallback',
    sourceLabel: 'Otomatik Kurumsal Tanıtım Kapağı',
    dataUrl: null,
    width: 1200,
    height: 630,
    isDocumentSheet: false,
    fileName: item.asset?.fileName ?? null,
    warningMessage:
      warningMessage ||
      (item.asset
        ? 'Orijinal dosya ve OG servisi alınamadı; kurumsal tanıtım kapağı oluşturuldu.'
        : 'Dosya ekli değil ve OG görseli erişilemedi; kurumsal tanıtım kapağı oluşturuldu.'),
  };
}
