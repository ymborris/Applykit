import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { Document, Packer, Paragraph, TextRun } from 'docx';

async function samplePdf() {
  const document = await PDFDocument.create();
  const page = document.addPage([400, 200]);
  const font = await document.embedFont(StandardFonts.Helvetica);
  page.drawText('ApplyKit OCR smoke test', { x: 30, y: 100, size: 24, font });
  return Buffer.from(await document.save());
}

async function samplePng(page: Page) {
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 100;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'white';
    context.fillRect(0, 0, 200, 100);
    context.fillStyle = 'black';
    context.fillRect(20, 20, 100, 50);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(encoded, 'base64');
}

async function sampleDocx() {
  const document = new Document({
    sections: [{ properties: {}, children: [
      new Paragraph({ children: [new TextRun('ApplyKit browser DOCX test')] }),
      new Paragraph({ children: [new TextRun('Second converted paragraph')] }),
    ] }],
  });
  return Buffer.from(await (await Packer.toBlob(document)).arrayBuffer());
}

async function uploadPdf(page: Page, bytes: Buffer) {
  await page.locator('input[type=file][accept*="pdf"]').setInputFiles({
    name: 'sample.pdf', mimeType: 'application/pdf', buffer: bytes,
  });
}

async function download(page: Page, name: string) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  const download = await pending;
  const path = await download.path();
  if (!path) throw new Error(`Download ${download.suggestedFilename()} has no local path`);
  return { download, bytes: await readFile(path) };
}

function isExternalRequest(_page: Page, url: string): boolean {
  if (!/^https?:/i.test(url)) return false;
  try {
    const testOrigin = new URL(process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3000').origin;
    return new URL(url).origin !== testOrigin;
  } catch {
    return true;
  }
}

test('public tool routes render without browser errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const route of [
    '/', '/pdf/ocr', '/pdf/redact', '/pdf/rotate', '/pdf/organize',
    '/pdf/watermark', '/pdf/page-numbers', '/image/crop', '/image/rotate', '/image/batch', '/billing',
    '/word-to-pdf', '/pdf/word', '/image-to-word', '/word-to-image', '/cv-maker', '/cover-letter-maker',
    '/passport-photo-maker', '/passport-photo-maker/us-nonimmigrant-visa', '/passport-photo-maker/canada-passport-online',
  ]) {
    const response = await page.goto(route);
    expect(response?.ok(), route).toBeTruthy();
    await expect(page.locator('h1').first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('PDF rotation produces a rotated downloadable PDF', async ({ page }) => {
  await page.goto('/pdf/rotate');
  await uploadPdf(page, await samplePdf());
  const process = page.getByRole('button', { name: 'Rotate PDF', exact: true });
  await expect(process).toBeEnabled();
  await process.click();
  await expect(page.getByText('Ready to download', { exact: true })).toBeVisible();
  const { download: file, bytes } = await download(page, 'Download PDF');
  expect(file.suggestedFilename()).toBe('sample-rotated.pdf');
  const output = await PDFDocument.load(bytes);
  expect(output.getPageCount()).toBe(1);
  expect(output.getPage(0).getRotation().angle).toBe(90);
});

test('permanent redaction produces a new image-only PDF', async ({ page }) => {
  await page.goto('/pdf/redact');
  await uploadPdf(page, await samplePdf());
  const process = page.getByRole('button', { name: 'Permanently redact PDF', exact: true });
  await expect(process).toBeEnabled();
  await process.click();
  await expect(page.getByText('Ready to download', { exact: true })).toBeVisible();
  const { download: file, bytes } = await download(page, 'Download PDF');
  expect(file.suggestedFilename()).toBe('sample-redacted.pdf');
  const output = await PDFDocument.load(bytes);
  expect(output.getPageCount()).toBe(1);
  expect(bytes.length).toBeGreaterThan(1000);
});

test('image crop honors percentages and downloads the result', async ({ page }) => {
  await page.goto('/image/crop');
  const image = await samplePng(page);
  await page.locator('input[type=file]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: image });
  await page.locator('#crop-x').fill('0');
  await page.locator('#crop-y').fill('0');
  await page.locator('#crop-width').fill('50');
  await page.locator('#crop-height').fill('50');
  await page.getByRole('button', { name: 'Crop image', exact: true }).click();
  await expect(page.getByText('100 × 50 px', { exact: false })).toBeVisible();
  const { download: file } = await download(page, 'Download result');
  expect(file.suggestedFilename()).toBe('sample-cropped.png');
});

test('batch image crop packages both outputs and a README', async ({ page }) => {
  await page.goto('/image/batch');
  const image = await samplePng(page);
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: image },
    { name: 'two.png', mimeType: 'image/png', buffer: image },
  ]);
  await page.locator('#batch-action').selectOption('crop');
  await page.locator('#batch-format').selectOption('image/png');
  await page.getByRole('button', { name: 'Create ZIP', exact: true }).click();
  await expect(page.getByText('Ready to download', { exact: true })).toBeVisible();
  const { download: file, bytes } = await download(page, 'Download result');
  expect(file.suggestedFilename()).toBe('applykit-image-batch.zip');
  const zip = await JSZip.loadAsync(bytes);
  expect(Object.keys(zip.files).sort()).toEqual(['01-one.png', '02-two.png', 'README.txt']);
  expect(await zip.file('README.txt')?.async('string')).toContain('processed locally');
});

test('OCR runs with local assets and makes no external processing request', async ({ page }) => {
  const externalRequests: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (isExternalRequest(page, url)) externalRequests.push(url);
  });
  await page.goto('/pdf/ocr');
  await uploadPdf(page, await samplePdf());
  await page.getByRole('button', { name: 'Recognize text', exact: true }).click();
  const text = page.locator('textarea').first();
  await expect(text).toHaveValue(/ApplyKit OCR smoke test/, { timeout: 180_000 });
  expect(externalRequests).toEqual([]);
});

test('alteration-prohibited passport categories stay reference-only with local preview', async ({ page }) => {
  await page.goto('/passport-photo-maker');
  await page.locator('#photo-country').selectOption('CM');
  await expect(page.locator('#photo-category')).toBeDisabled();
  await expect(page.locator('.catalog-status')).toContainText('Requirements being verified');
  await page.locator('#photo-country').selectOption('CA');
  await page.locator('#photo-category').selectOption('canada-passport-online');
  await expect(page.getByText('Verified requirements · reference only', { exact: true })).toBeVisible();
  await expect(page.getByText('Original and unaltered photo required', { exact: true })).toBeVisible();
  const image = await samplePng(page);
  await page.locator('input[type=file]').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: image });
  await expect(page.getByAltText('Passport photo upload preview')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Crop unavailable — requirements only', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Download photo', exact: true })).toHaveCount(0);

  await page.goto('/passport-photo-maker/uk-visa-permission');
  await expect(page.getByText('Official-source record · conflict noted', { exact: true })).toBeVisible();
  await expect(page.getByText('Unresolved source conflict', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open requirements and local upload', exact: true })).toBeVisible();
});

test('US photo preset checks numbers and recovers from automatic estimation with a manual download', async ({ page }) => {
  const externalRequests: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (isExternalRequest(page, url)) externalRequests.push(url);
  });
  await page.goto('/passport-photo-maker?spec=us-nonimmigrant-visa');
  await expect(page.locator('#photo-country')).toHaveValue('US');
  await expect(page.locator('#photo-category')).toHaveValue('us-nonimmigrant-visa');
  const image = await samplePng(page);
  await page.locator('input[type=file]').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: image });
  await expect(page.getByRole('button', { name: 'Apply manual crop & size', exact: true })).toBeEnabled();

  await page.locator('#photo-output-width').fill('599');
  await page.locator('#photo-output-height').fill('599');
  await page.getByRole('button', { name: 'Apply manual crop & size', exact: true }).click();
  await expect(page.locator('.photo-notice[role="alert"]')).toContainText('600 × 600');

  await page.locator('#photo-output-width').fill('600');
  await page.locator('#photo-output-height').fill('600');
  await page.getByRole('button', { name: 'Auto-crop & size (estimate)', exact: true }).click();
  await expect(page.locator('.photo-notice[role="alert"]')).toContainText(/could not estimate|not enough room/);
  await page.getByRole('button', { name: 'Apply manual crop & size', exact: true }).click();
  await expect(page.getByText('Ready to download', { exact: true })).toBeVisible();
  await expect(page.getByText('Numeric output checks passed', { exact: true })).toBeVisible();
  await expect(page.locator('.photo-result-meta')).toContainText('600 × 600 px');
  await expect(page.locator('.photo-result-meta')).toContainText('image/jpeg');

  const { download: file, bytes } = await download(page, 'Download photo');
  expect(file.suggestedFilename()).toBe('us-nonimmigrant-visa-600x600.jpg');
  expect(bytes.length).toBeGreaterThan(0);
  expect(bytes.length).toBeLessThanOrEqual(240_000);
  expect(bytes[0]).toBe(0xff);
  expect(bytes[1]).toBe(0xd8);
  const dimensions = await page.evaluate(async (encoded) => {
    const response = await fetch(`data:image/jpeg;base64,${encoded}`);
    const bitmap = await createImageBitmap(await response.blob());
    return { width: bitmap.width, height: bitmap.height };
  }, bytes.toString('base64'));
  expect(dimensions).toEqual({ width: 600, height: 600 });
  expect(externalRequests).toEqual([]);
});

test('background removal keeps the AI gate and offers reviewed local color removal', async ({ page }) => {
  await page.goto('/background-remover');
  await expect(page.getByText('AI background-removal gate remains', { exact: true })).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Remove selected background color', exact: true })).toBeDisabled();
  await expect(page.getByText('No automatic AI subject-removal model is approved.', { exact: false })).toBeVisible();
});

test('PDF signing is clearly a visible stamp, not certificate signing', async ({ page }) => {
  await page.goto('/pdf/sign');
  await uploadPdf(page, await samplePdf());
  await page.locator('#pdf-signer-name').fill('Local TestSigner');
  await page.getByRole('button', { name: 'Add visible signature', exact: true }).click();
  await expect(page.getByText('Visible signature stamp added locally. This is not a cryptographic digital signature.', { exact: true })).toBeVisible();
  const { download: file, bytes } = await download(page, 'Download PDF');
  expect(file.suggestedFilename()).toBe('sample-signed.pdf');
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
});

test('browser DOCX conversion processes and downloads a readable PDF', async ({ page }) => {
  await page.goto('/word-to-pdf');
  await page.locator('input[type=file]').setInputFiles({
    name: 'sample.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await sampleDocx(),
  });
  await page.getByRole('button', { name: 'Convert Word to PDF', exact: true }).click();
  await expect(page.getByText('Preview', { exact: true })).toBeVisible();
  await expect(page.getByText('ApplyKit browser DOCX test', { exact: false })).toBeVisible();
  const { download: file, bytes } = await download(page, 'Download PDF');
  expect(file.suggestedFilename()).toBe('sample.pdf');
  const output = await PDFDocument.load(bytes);
  expect(output.getPageCount()).toBeGreaterThan(0);
});

test('reciprocal image/PDF and PDF/Word routes produce valid downloads', async ({ page }) => {
  const image = await samplePng(page);
  await page.goto('/image-to-pdf');
  await page.locator('input[type=file]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: image });
  await page.getByRole('button', { name: 'Create PDF', exact: true }).click();
  const pdfDownload = await download(page, 'Download PDF');
  expect((await PDFDocument.load(pdfDownload.bytes)).getPageCount()).toBe(1);

  await page.goto('/pdf/images');
  await uploadPdf(page, await samplePdf());
  await page.getByRole('button', { name: 'Create page-image ZIP', exact: true }).click();
  const imageDownload = await download(page, 'Download ZIP');
  const imagesZip = await JSZip.loadAsync(imageDownload.bytes);
  expect(Object.keys(imagesZip.files).some((name) => name.endsWith('.png'))).toBe(true);

  await page.goto('/pdf/word');
  await uploadPdf(page, await samplePdf());
  await page.getByRole('button', { name: 'Create Word document', exact: true }).click();
  const wordDownload = await download(page, 'Download DOCX');
  const wordZip = await JSZip.loadAsync(wordDownload.bytes);
  expect(await wordZip.file('word/document.xml')?.async('string')).toContain('ApplyKit OCR smoke test');
});

test('Word to image creates a reviewable page-image ZIP', async ({ page }) => {
  await page.goto('/word-to-image');
  await page.locator('input[type=file]').setInputFiles({
    name: 'sample.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await sampleDocx(),
  });
  await page.getByRole('button', { name: 'Convert Word to images', exact: true }).click();
  await expect(page.getByText('The DOCX was converted locally. Review the downloaded page images; image-only DOCX files use their embedded images when no text is available.', { exact: true })).toBeVisible();
  const { bytes } = await download(page, 'Download ZIP');
  const zip = await JSZip.loadAsync(bytes);
  expect(Object.keys(zip.files).some((name) => name.endsWith('.png'))).toBe(true);
});

test('image conversion and document upload remain local and reviewable', async ({ page }) => {
  const externalRequests: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (isExternalRequest(page, url)) externalRequests.push(url);
  });
  await page.goto('/cv-maker');
  await expect(page.getByText('Upload documents to review', { exact: true })).toBeVisible();
  const image = await samplePng(page);
  await page.locator('input[type=file]').setInputFiles({ name: 'profile.png', mimeType: 'image/png', buffer: image });
  await expect(page.getByText('1 document selected', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Extract text locally', exact: true })).toBeEnabled();
  expect(externalRequests).toEqual([]);
  await page.goto('/image-to-word');
  await page.locator('input[type=file]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: image });
  await page.getByRole('button', { name: 'Convert image to DOCX', exact: true }).click();
  const { download: file, bytes } = await download(page, 'Download DOCX');
  expect(file.suggestedFilename()).toBe('sample.docx');
  const zip = await JSZip.loadAsync(bytes);
  expect(zip.file('[Content_Types].xml')).not.toBeNull();
  expect(Object.keys(zip.files).some((name) => name.startsWith('word/media/'))).toBe(true);
  expect(externalRequests).toEqual([]);
});

test('AI suggestions reject an unauthenticated request', async ({ request }) => {
  const response = await request.post('/api/ai/suggest', {
    data: { mode: 'cv', field: 'summary', profession: 'Accountant' },
  });
  expect(response.status()).toBe(401);
});

test('download authorization rejects an unauthenticated request', async ({ request }) => {
  const response = await request.post('/api/downloads', {
    data: { action: 'authorize', tool: 'pdf-ocr-docx', idempotencyKey: 'unauthenticated-e2e' },
  });
  expect(response.status()).toBe(401);
});
