import type { OcrResult } from '@/lib/ocr';

/** Remove only control characters that make document editors unreliable. */
export function proofreadOcrText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+$/gm, '')
    .trim();
}

/** Build an editable DOCX from the user's proofread OCR pages. */
export async function ocrResultToDocx(result: Pick<OcrResult, 'pages'>): Promise<Blob> {
  if (!result.pages.length) throw new Error('There are no OCR pages to export.');
  const { Document, Packer, Paragraph, TextRun } = await import('docx');
  const children = result.pages.flatMap((page) => {
    const lines = proofreadOcrText(page.text).split('\n');
    return [
      new Paragraph({ children: [new TextRun({ text: `Page ${page.pageNumber}`, bold: true })] }),
      ...lines.map((line) => new Paragraph({ children: [new TextRun({ text: line || ' ' })] })),
      new Paragraph({ children: [new TextRun({ text: ' ' })] }),
    ];
  });
  const document = new Document({
    creator: 'ApplyKit',
    title: 'Proofread OCR document',
    description: 'Created locally from browser OCR and user-proofread text.',
    sections: [{ properties: {}, children }],
  });
  return Packer.toBlob(document);
}
