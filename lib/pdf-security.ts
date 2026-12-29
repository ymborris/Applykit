import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt';
import { blobFromBytes } from '@/lib/blob';
import { fileToPngBlob } from '@/lib/image';

export type PdfProtectionOptions = {
  userPassword: string;
  ownerPassword?: string;
  allowPrinting?: boolean;
  allowModifying?: boolean;
  allowCopying?: boolean;
  allowAnnotating?: boolean;
  allowFillingForms?: boolean;
};

/** Apply real password encryption locally. Permissions remain advisory in PDF readers. */
export async function protectPdf(file: Blob, options: PdfProtectionOptions): Promise<Blob> {
  if (!options.userPassword) throw new Error('Enter a password to open the protected PDF.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const encrypted = await encryptPDF(bytes, options.userPassword, {
    ownerPassword: options.ownerPassword || options.userPassword,
    algorithm: 'AES-256',
    allowPrinting: options.allowPrinting ?? true,
    allowModifying: options.allowModifying ?? false,
    allowCopying: options.allowCopying ?? false,
    allowAnnotating: options.allowAnnotating ?? false,
    allowFillingForms: options.allowFillingForms ?? false,
  });
  return blobFromBytes(encrypted);
}

export type PdfSignOptions = {
  signerName: string;
  pageNumber?: number;
  signatureImage?: File;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  signedAt?: Date;
};

/**
 * Add a visible signature stamp. This is intentionally not represented as a
 * cryptographic digital signature or as identity verification.
 */
export async function signPdf(file: Blob, options: PdfSignOptions): Promise<Blob> {
  const signerName = options.signerName.trim();
  if (!signerName) throw new Error('Enter the signer name for the visible signature.');
  const pdf = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()), { ignoreEncryption: false });
  const pageNumber = options.pageNumber ?? 1;
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pdf.getPageCount()) {
    throw new Error(`Choose a page between 1 and ${pdf.getPageCount()}.`);
  }
  const page = pdf.getPage(pageNumber - 1);
  const { width: pageWidth, height: pageHeight } = page.getSize();
  const width = options.width ?? Math.min(220, pageWidth - 100);
  const height = options.height ?? 60;
  const x = options.x ?? 50;
  const y = options.y ?? 50;
  if (width <= 0 || height <= 0 || x < 0 || y < 0 || x + width > pageWidth || y + height > pageHeight) {
    throw new Error('The signature box must fit inside the selected page.');
  }
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const date = (options.signedAt ?? new Date()).toISOString().slice(0, 10);
  if (options.signatureImage) {
    const png = await fileToPngBlob(options.signatureImage);
    const image = await pdf.embedPng(new Uint8Array(await png.arrayBuffer()));
    const scale = Math.min(width / image.width, height / image.height);
    const imageWidth = image.width * scale;
    const imageHeight = image.height * scale;
    page.drawImage(image, { x: x + (width - imageWidth) / 2, y: y + (height - imageHeight) / 2, width: imageWidth, height: imageHeight });
  } else {
    page.drawRectangle({ x, y, width, height, borderColor: rgb(0.35, 0.35, 0.35), borderWidth: 1 });
    page.drawText(signerName, { x: x + 8, y: y + height / 2 + 4, size: 13, font, color: rgb(0.1, 0.1, 0.1) });
  }
  page.drawText(`Visible signature · ${signerName} · ${date}`, { x, y: Math.max(10, y - 14), size: 8, font, color: rgb(0.35, 0.35, 0.35) });
  return blobFromBytes(await pdf.save());
}
