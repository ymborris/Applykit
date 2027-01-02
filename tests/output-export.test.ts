import { describe, expect, it } from 'vitest';
import {
  OUTPUT_FORMATS,
  buildOutputBundle,
  normalizeOutputFormats,
  outputBundleFilename,
} from '@/lib/output-export';

const document = {
  slug: 'checklist-doc',
  title: 'Checklist document',
  paragraphs: ['First paragraph.', 'Second paragraph.'],
  footer: 'ApplyKit',
};

describe('reusable download-format picker policy', () => {
  it('offers exactly the four documented formats', () => {
    expect(OUTPUT_FORMATS).toEqual(['pdf', 'docx', 'png', 'text']);
  });

  it('requires at least one format with a clear message', () => {
    expect(() => normalizeOutputFormats([])).toThrow('Choose at least 1 download format');
  });

  it('rejects more than two formats with a clear message', () => {
    expect(() => normalizeOutputFormats(['pdf', 'docx', 'png'])).toThrow('Choose at most 2 download formats');
  });

  it('keeps selection order canonical and deduplicates', () => {
    expect(normalizeOutputFormats(['text', 'pdf', 'pdf'])).toEqual(['pdf', 'text']);
    expect(normalizeOutputFormats(new Set(['png']))).toEqual(['png']);
  });

  it('rejects unknown formats explicitly', () => {
    expect(() => normalizeOutputFormats(['xlsx' as string])).toThrow('Unsupported download format');
  });

  it('names a single-format file by extension and two formats as a ZIP', () => {
    expect(outputBundleFilename('checklist-doc', ['pdf'])).toBe('checklist-doc.pdf');
    expect(outputBundleFilename('checklist-doc', ['text'])).toBe('checklist-doc.txt');
    expect(outputBundleFilename('checklist-doc', ['pdf', 'text'])).toBe('checklist-doc-applykit-formats.zip');
  });

  it('delivers one format as its file and two formats as one ZIP bundle', async () => {
    const single = await buildOutputBundle(['text'], document);
    expect(single.type).toContain('text/plain');
    const double = await buildOutputBundle(['pdf', 'text'], document);
    expect(double.type).toBe('application/zip');
    const bytes = new Uint8Array(await double.arrayBuffer());
    // ZIP local-file header magic "PK\x03\x04".
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });

  it('PNG export states its browser requirement instead of producing broken output', async () => {
    await expect(buildOutputBundle(['png'], document)).rejects.toThrow(/browser/i);
  });
});
