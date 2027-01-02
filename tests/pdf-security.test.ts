import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { blobFromBytes } from '@/lib/blob';
import { extractPdfText } from '@/lib/pdf-processor';
import { protectPdf, signPdf } from '@/lib/pdf-security';

async function sourcePdf() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([400, 250]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText('ApplyKit security test', { x: 20, y: 150, size: 14, font });
  return blobFromBytes(await pdf.save());
}

describe('PDF protection and visible signing', () => {
  it('encrypts with AES-256 and opens only with the correct password', async () => {
    const protectedPdf = await protectPdf(await sourcePdf(), { userPassword: 'open secret', ownerPassword: 'owner secret' });
    const text = await extractPdfText(protectedPdf, { password: 'open secret' });
    expect(text).toContain('ApplyKit security test');
    await expect(extractPdfText(protectedPdf, { password: 'wrong secret' })).rejects.toThrow();
  });

  it('adds a visible signer stamp without claiming cryptographic signing', async () => {
    const signed = await signPdf(await sourcePdf(), { signerName: 'Ada Lovelace', signedAt: new Date('2026-12-28T00:00:00Z') });
    const text = await extractPdfText(signed);
    expect(text).toContain('Ada Lovelace');
    expect(text).toContain('Visible signature');
  });
});
