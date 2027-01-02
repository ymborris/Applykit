import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  creditCostForOutput,
  FREE_CORE_ROUTES,
  PAID_OUTPUTS,
  passCanCoverTool,
  sandboxAnchorCode,
  sandboxDisplayPriceCents,
} from '@/src/lib/monetization';
import { OCR_PAGE_BLOCK_SIZE } from '@/src/lib/pricing';

describe('ApplyKit paid-output policy', () => {
  it('keeps pass scopes isolated and does not invent PDF/Image Plus coverage', () => {
    expect(passCanCoverTool('passport-full', 'job-search-pass')).toBe(true);
    expect(passCanCoverTool('pdf-ocr-docx', 'job-search-pass')).toBe(true);
    expect(passCanCoverTool('cv-export', 'job-search-pass')).toBe(true);
    expect(passCanCoverTool('application-bundle-export', 'job-search-pass')).toBe(true);
    expect(passCanCoverTool('niche-report', 'job-search-pass')).toBe(false);
    expect(passCanCoverTool('seller-pack', 'job-search-pass')).toBe(false);
    expect(passCanCoverTool('brand-kit-expanded', 'job-search-pass')).toBe(false);
    expect(passCanCoverTool('niche-report', 'seller-pro')).toBe(true);
    expect(passCanCoverTool('seller-pack', 'seller-pro')).toBe(true);
    expect(passCanCoverTool('brand-kit-expanded', 'seller-pro')).toBe(true);
    expect(passCanCoverTool('ai-background-batch', 'seller-pro')).toBe(true);
    expect(passCanCoverTool('cv-export', 'student-pass')).toBe(false);
    expect(passCanCoverTool('niche-report', 'student-pass')).toBe(false);
    expect(PAID_OUTPUTS.every((output) => !output.allowedPasses.includes('pdf-image-plus'))).toBe(true);
  });

  it('charges OCR upfront by the actual 10-page block count', () => {
    expect(OCR_PAGE_BLOCK_SIZE).toBe(10);
    expect([1, 10, 11, 20, 21].map((pageCount) => creditCostForOutput('pdf-ocr-docx', { pageCount }))).toEqual([1, 1, 2, 2, 3]);
    expect(() => creditCostForOutput('pdf-ocr-docx')).toThrow('page count');
    expect(() => creditCostForOutput('pdf-ocr-docx', { pageCount: 0 })).toThrow('page count');
    expect(() => creditCostForOutput('pdf-ocr-docx', { pageCount: 1.5 })).toThrow('page count');
  });

  it('rejects page counts for non-OCR exports and enforces real pack limits', () => {
    expect(creditCostForOutput('seller-pack', { unitCount: 20 })).toBe(1);
    expect(() => creditCostForOutput('seller-pack', { unitCount: 21 })).toThrow('20');
    expect(() => creditCostForOutput('seller-pack', { unitCount: 2, pageCount: 1 })).toThrow('only valid for OCR');
    expect(() => creditCostForOutput('cv-export', { pageCount: 1 })).toThrow('only valid for OCR');
    expect(() => creditCostForOutput('cover-letter-export', { pageCount: 1 })).toThrow('only valid for OCR');
    expect(creditCostForOutput('application-bundle-export')).toBe(2);
    expect(() => creditCostForOutput('ai-background-full')).toThrow('not available');
  });

  it('does not expose unconfirmed products or Seller Pro sandbox checkout', () => {
    expect(PAID_OUTPUTS.map((output) => output.tool)).not.toContain('pdf-ocr-visual');
    expect(PAID_OUTPUTS.map((output) => output.tool)).not.toContain('pdf-word-pro');
    expect(sandboxAnchorCode('sandbox_seller_pro_monthly')).toBeUndefined();
    expect(sandboxAnchorCode('sandbox_photo_credit')).toBe('credits_single');
    expect(sandboxDisplayPriceCents('sandbox_photo_credit')).toBe(299);
    expect(sandboxDisplayPriceCents('sandbox_job_search_pass')).toBe(799);
    expect(sandboxDisplayPriceCents('sandbox_seller_pro_monthly')).toBe(0);
  });

  it('charges CV and cover-letter downloads separately and the ZIP as two documents', () => {
    expect(creditCostForOutput('cv-export')).toBe(1);
    expect(creditCostForOutput('cover-letter-export')).toBe(1);
    expect(creditCostForOutput('application-bundle-export')).toBe(2);
    expect(PAID_OUTPUTS.find((output) => output.tool === 'application-bundle-export')?.available).toBe(true);
    expect(PAID_OUTPUTS.find((output) => output.tool === 'application-bundle-export')?.allowedPasses).toContain('job-search-pass');
    const editor = readFileSync('components/document-editor.tsx', 'utf8');
    expect(editor).toContain('Download CV — 1 credit');
    expect(editor).toContain('Download Cover Letter — 1 credit');
    expect(editor).toContain('confirmBeforeCharge');
    expect(editor).not.toContain('first export free');
  });

  it('keeps the confirmed free core routes explicit', () => {
    expect(FREE_CORE_ROUTES).toEqual(expect.arrayContaining([
      '/application-tracker', '/ats-checker', '/image-to-pdf', '/pdf/merge', '/pdf/word',
    ]));
    expect(FREE_CORE_ROUTES).not.toContain('/pdf/ocr');
    expect(FREE_CORE_ROUTES).not.toContain('/background-remover');
  });
});

describe('paid export integration safeguards', () => {
  it('uses actual OCR pages and does not offer a standalone visual ZIP', () => {
    const source = readFileSync('components/pdf-ocr-tool.tsx', 'utf8');
    expect(source).toContain('pageCount: result.pages.length');
    expect(source).not.toContain('exportVisualPack');
    expect(source).not.toContain('visual-regions.zip');
    expect(source).toContain('Download text (free)');
  });

  it('uses generated Seller image counts rather than a hard-coded unit count', () => {
    const source = readFileSync('components/seller-studio.tsx', 'utf8');
    expect(source).toContain('unitCount={listing ? result.imageCount : 1}');
    expect(source).toContain('createListingPackFromImages');
    expect(source).not.toContain('downloadBlob(result');
  });
});
