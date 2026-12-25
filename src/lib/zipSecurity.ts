export const MAX_ZIP_ENTRIES = 100;
export const MAX_ZIP_SINGLE_ENTRY_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 60 * 1024 * 1024; // 60 MB
export const MAX_ZIP_COMPRESSION_RATIO = 100;

export type ZipPreviewKind = 'pdf' | 'image' | 'docx';

export interface SafeZipEntryCandidate {
  path: string;
  fileName: string;
  extension: string;
  kind: ZipPreviewKind;
  priority: 1 | 2 | 3;
  uncompressedSize: number;
}

export interface RawZipEntryMetadata {
  name: string;
  dir: boolean;
  uncompressedSize: number;
  compressedSize: number;
}

export interface ZipSecurityInspectionResult {
  ok: boolean;
  entries: SafeZipEntryCandidate[];
  rejectedUnsafePaths: string[];
  errorMessage?: string;
}

export function isSafeZipEntryPath(entryPath: string): boolean {
  if (!entryPath || typeof entryPath !== 'string') return false;
  if (entryPath.includes('\0')) return false;

  const normalized = entryPath.replace(/\\/g, '/');
  if (normalized.startsWith('/') || normalized.startsWith('../')) return false;
  if (/^[a-zA-Z]:/.test(normalized)) return false;

  const segments = normalized.split('/');
  for (const seg of segments) {
    if (seg === '..') return false;
  }

  return true;
}

export function classifySupportedPreviewExtension(
  filePath: string,
): { extension: string; kind: ZipPreviewKind; priority: 1 | 2 | 3 } | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.pdf')) {
    return { extension: '.pdf', kind: 'pdf', priority: 1 };
  }
  if (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp')
  ) {
    const ext = lower.slice(lower.lastIndexOf('.'));
    return { extension: ext, kind: 'image', priority: 2 };
  }
  if (lower.endsWith('.docx')) {
    return { extension: '.docx', kind: 'docx', priority: 3 };
  }
  return null;
}

function isIgnoredSystemEntry(entryPath: string): boolean {
  const normalized = entryPath.replace(/\\/g, '/');
  const base = normalized.split('/').pop() || '';
  return (
    normalized.startsWith('__MACOSX/') ||
    normalized.includes('/__MACOSX/') ||
    base === '.DS_Store' ||
    base === 'Thumbs.db' ||
    base.startsWith('~$')
  );
}

/**
 * Inspects ZIP archive entries for path traversal, entry count overflow,
 * ZIP bombs (decompressed size & ratio), and returns previewable entries sorted
 * by priority: 1. PDF, 2. JPG/JPEG/PNG/WEBP, 3. DOCX.
 */
export function inspectZipEntries(
  rawEntries: RawZipEntryMetadata[],
): ZipSecurityInspectionResult {
  if (rawEntries.length > MAX_ZIP_ENTRIES) {
    return {
      ok: false,
      entries: [],
      rejectedUnsafePaths: [],
      errorMessage: `ZIP arşivi güvenlik sınırını aşıyor (en fazla ${MAX_ZIP_ENTRIES} dosya desteklenir, bulunan: ${rawEntries.length}).`,
    };
  }

  const rejectedUnsafePaths: string[] = [];
  const candidates: SafeZipEntryCandidate[] = [];
  let totalUncompressed = 0;

  for (const entry of rawEntries) {
    if (!isSafeZipEntryPath(entry.name)) {
      rejectedUnsafePaths.push(entry.name);
      continue;
    }

    if (entry.dir || isIgnoredSystemEntry(entry.name)) {
      continue;
    }

    const uncompressed = Number.isFinite(entry.uncompressedSize) ? entry.uncompressedSize : 0;
    const compressed = Number.isFinite(entry.compressedSize) ? entry.compressedSize : 0;

    if (uncompressed > MAX_ZIP_SINGLE_ENTRY_BYTES) {
      return {
        ok: false,
        entries: [],
        rejectedUnsafePaths,
        errorMessage: `ZIP içindeki "${entry.name}" dosyası 25 MB güvenlik sınırını aşıyor.`,
      };
    }

    if (
      compressed > 0 &&
      uncompressed > 5 * 1024 * 1024 &&
      uncompressed / compressed > MAX_ZIP_COMPRESSION_RATIO
    ) {
      return {
        ok: false,
        entries: [],
        rejectedUnsafePaths,
        errorMessage: `ZIP içindeki "${entry.name}" dosyasında anormal sıkıştırma oranı tespit edildi (güvenlik nedeniyle engellendi).`,
      };
    }

    totalUncompressed += uncompressed;
    if (totalUncompressed > MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES) {
      return {
        ok: false,
        entries: [],
        rejectedUnsafePaths,
        errorMessage: 'ZIP arşivinin toplam açılmış boyutu 60 MB güvenlik sınırını aşıyor.',
      };
    }

    const classified = classifySupportedPreviewExtension(entry.name);
    if (!classified) {
      continue;
    }

    const normalized = entry.name.replace(/\\/g, '/');
    const fileName = normalized.split('/').pop() || normalized;

    candidates.push({
      path: entry.name,
      fileName,
      extension: classified.extension,
      kind: classified.kind,
      priority: classified.priority,
      uncompressedSize: uncompressed,
    });
  }

  if (rejectedUnsafePaths.length > 0 && candidates.length === 0) {
    return {
      ok: false,
      entries: [],
      rejectedUnsafePaths,
      errorMessage: 'ZIP arşivinde güvensiz dosya yolu (path traversal) tespit edildi.',
    };
  }

  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.fileName.localeCompare(b.fileName, 'tr');
  });

  return {
    ok: true,
    entries: candidates,
    rejectedUnsafePaths,
  };
}
