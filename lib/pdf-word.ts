import { extractPdfText } from '@/lib/pdf-processor';

/** Convert selectable PDF text to a simple editable DOCX. Scanned pages need OCR first. */
export async function pdfToWord(file: Blob, extractedText?: string) {
  const text = extractedText ?? await extractPdfText(file);
  if (!text.replace(/Page \d+|\s/g, '').trim()) {
    throw new Error('No selectable text was found. This PDF may be scanned; use the OCR tool instead.');
  }
  const { Document, Packer, Paragraph, TextRun } = await import('docx');
  const paragraphs = text.split('\n').map((line) => new Paragraph({
    children: [new TextRun({ text: line.length ? line : ' ' })],
  }));
  const document = new Document({
    sections: [{ properties: {}, children: paragraphs }],
  });
  return Packer.toBlob(document);
}
