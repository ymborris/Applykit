import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { createProfilePdf } from '@/lib/document-pdf';
import { emptyProfile } from '@/lib/profile';
import { modernCvTemplates } from '@/lib/cv-templates';

describe('local profile PDF export', () => {
  it('creates a readable CV PDF without a server', async () => {
    const blob = await createProfilePdf({
      ...emptyProfile,
      fullName: 'Test User',
      headline: 'Product designer',
      summary: 'A local test profile.',
      experience: 'Designer · Example · 2026',
    }, 'cv');
    const document = await PDFDocument.load(await blob.arrayBuffer());
    expect(document.getPageCount()).toBeGreaterThan(0);
    expect(blob.type).toBe('application/pdf');
  });

  it('provides at least ten original PDF layouts with Unicode text', async () => {
    expect(modernCvTemplates.length).toBeGreaterThanOrEqual(10);
    for (const template of modernCvTemplates) {
      const blob = await createProfilePdf({ ...emptyProfile, fullName: 'Zoë — Douala', summary: 'Café profile' }, 'cv', { template: template.id });
      const document = await PDFDocument.load(await blob.arrayBuffer());
      expect(document.getPageCount()).toBeGreaterThan(0);
    }
  });
});
