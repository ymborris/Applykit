import JSZip from 'jszip';
import { PDFDocument, rgb } from 'pdf-lib';
import type { PhotoProcessResult } from '@/lib/photo-crop';
import { photoSpecCropEnabled, type LaunchEnabledPhotoSpec } from '@/lib/photo-specs';

const mmToPoints = (millimetres: number) => millimetres * 72 / 25.4;

/** Package the reviewed digital output and a verified-size print sheet. */
export async function createPassportDownloadPack(result: PhotoProcessResult, spec: LaunchEnabledPhotoSpec): Promise<Blob> {
  if (!photoSpecCropEnabled(spec)) throw new Error('Reference-only passport specifications cannot be exported.');
  if (!spec.printWidthMm || !spec.printHeightMm || spec.printWidthMm <= 0 || spec.printHeightMm <= 0) {
    throw new Error('This specification has no verified print dimensions, so a passport pack cannot be created.');
  }
  const extension = result.blob.type === 'image/png' ? 'png' : 'jpg';
  const digitalName = `${spec.slug}-${result.width}x${result.height}.${extension}`;
  const zip = new JSZip();
  zip.file(`digital/${digitalName}`, result.blob);

  const document = await PDFDocument.create();
  document.setTitle(`${spec.categoryLabel} — print sheet`);
  const pageWidth = mmToPoints(spec.printWidthMm) + 72;
  const pageHeight = mmToPoints(spec.printHeightMm) + 112;
  const page = document.addPage([pageWidth, pageHeight]);
  const imageBytes = new Uint8Array(await result.blob.arrayBuffer());
  const image = result.blob.type === 'image/png' ? await document.embedPng(imageBytes) : await document.embedJpg(imageBytes);
  const maxWidth = pageWidth - 72;
  const maxHeight = pageHeight - 112;
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  const x = (pageWidth - width) / 2;
  const y = 72 + (maxHeight - height) / 2;
  page.drawImage(image, { x, y, width, height });
  page.drawRectangle({ x: x - 8, y: y - 8, width: width + 16, height: height + 16, borderColor: rgb(0.2, 0.2, 0.2), borderWidth: 0.5 });
  page.drawText(`Cut along the crop marks. Print at 100% scale; verify ${spec.printWidthMm} x ${spec.printHeightMm} mm.`, { x: 36, y: 30, size: 8 });
  page.drawText('ApplyKit formatting aid — not a guarantee of official acceptance.', { x: 36, y: 42, size: 8 });
  zip.file(`print/${spec.slug}-print-sheet.pdf`, await document.save());
  zip.file('manifest.json', `${JSON.stringify({
    format: 'ApplyKit passport download pack',
    spec: spec.slug,
    digital: { file: `digital/${digitalName}`, width: result.width, height: result.height, type: result.blob.type },
    print: { file: `print/${spec.slug}-print-sheet.pdf`, widthMm: spec.printWidthMm, heightMm: spec.printHeightMm },
    compliance: 'Reference-only and conflicted specifications are not exportable. Review official requirements before use.',
  }, null, 2)}\n`);
  zip.file('README.txt', [
    'ApplyKit passport download pack',
    '',
    'The digital image and print sheet were packaged locally after export authorization.',
    'Print at 100% scale and check the actual dimensions with a ruler before cutting.',
    'ApplyKit does not guarantee government or issuer acceptance.',
  ].join('\n'));
  return zip.generateAsync({ type: 'blob' });
}
