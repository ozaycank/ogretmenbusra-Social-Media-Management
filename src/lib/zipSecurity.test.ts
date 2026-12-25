import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectZipEntries, isSafeZipEntryPath, MAX_ZIP_ENTRIES } from './zipSecurity';

test('isSafeZipEntryPath blocks path traversal and absolute paths', () => {
  assert.equal(isSafeZipEntryPath('etkinlik/a-sesi.pdf'), true);
  assert.equal(isSafeZipEntryPath('../secret.pdf'), false);
  assert.equal(isSafeZipEntryPath('folder/../../evil.pdf'), false);
  assert.equal(isSafeZipEntryPath('/etc/passwd'), false);
  assert.equal(isSafeZipEntryPath('C:\\Windows\\system.ini'), false);
});

test('inspectZipEntries sorts previewable files by priority: PDF > Image > DOCX', () => {
  const res = inspectZipEntries([
    { name: 'notlar.docx', dir: false, uncompressedSize: 20_000, compressedSize: 10_000 },
    { name: '__MACOSX/._kapak.jpg', dir: false, uncompressedSize: 1_000, compressedSize: 500 },
    { name: 'kapak.jpg', dir: false, uncompressedSize: 50_000, compressedSize: 45_000 },
    { name: 'calisma.pdf', dir: false, uncompressedSize: 100_000, compressedSize: 80_000 },
    { name: 'readme.txt', dir: false, uncompressedSize: 500, compressedSize: 300 },
  ]);

  assert.equal(res.ok, true);
  assert.equal(res.entries.length, 3);
  assert.equal(res.entries[0].kind, 'pdf');
  assert.equal(res.entries[1].kind, 'image');
  assert.equal(res.entries[2].kind, 'docx');
});

test('inspectZipEntries rejects ZIP bombs and excessive file counts', () => {
  const bomb = inspectZipEntries([
    { name: 'huge.pdf', dir: false, uncompressedSize: 20 * 1024 * 1024, compressedSize: 1000 },
  ]);
  assert.equal(bomb.ok, false);
  assert.match(bomb.errorMessage || '', /sıkıştırma oranı/);

  const tooMany = Array.from({ length: MAX_ZIP_ENTRIES + 5 }, (_, idx) => ({
    name: `file_${idx}.jpg`,
    dir: false,
    uncompressedSize: 1000,
    compressedSize: 900,
  }));
  const countRes = inspectZipEntries(tooMany);
  assert.equal(countRes.ok, false);
  assert.match(countRes.errorMessage || '', /güvenlik sınırını/);
});
