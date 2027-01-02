import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { Document, Packer, Paragraph, TextRun } from 'docx';

async function samplePdf(pageCount = 1) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < pageCount; index += 1) {
    const page = document.addPage([300 + index, 400 + index]);
    page.drawText(index === 0 ? 'ApplyKit OCR smoke test' : `ApplyKit page ${index + 1}`, { x: 30, y: 100, size: 24, font });
  }
  return Buffer.from(await document.save());
}

async function samplePng(page: Page, width = 200, height = 100) {
  const encoded = await page.evaluate(({ width, height }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'white';
    context.fillRect(0, 0, width, height);
    context.fillStyle = 'black';
    context.fillRect(20, 20, Math.min(100, width - 20), Math.min(50, height - 20));
    return canvas.toDataURL('image/png').split(',')[1];
  }, { width, height });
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
    '/word-to-pdf', '/pdf/word', '/image-to-word', '/word-to-image', '/job-seekers', '/pricing', '/cv-maker', '/cover-letter-maker',
    '/passport-photo-maker', '/passport-photo-maker/us-nonimmigrant-visa', '/passport-photo-maker/canada-passport-online',
  ]) {
    const response = await page.goto(route);
    expect(response?.ok(), route).toBeTruthy();
    await expect(page.locator('h1').first()).toBeVisible();
  }
  const homeLink = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Home', exact: true });
  await expect(homeLink).toBeVisible();
  await expect(homeLink).toHaveAttribute('href', '/');
  await page.setViewportSize({ width: 640, height: 900 });
  await expect(homeLink).toBeVisible();

  await page.goto('/job-seekers');
  await expect(page.getByRole('heading', { name: 'Job Seekers Hub', exact: true })).toBeVisible();
  for (const href of ['/cv-maker', '/cover-letter-maker', '/ats-checker', '/application-tracker', '/application-bundle']) {
    await expect(page.locator('main').locator(`a[href="${href}"]`).first()).toBeVisible();
  }
  await expect(page.locator('main').getByText('Always free · Open tracker', { exact: false })).toBeVisible();

  const sitemapResponse = await page.goto('/sitemap.xml');
  expect(sitemapResponse?.ok()).toBeTruthy();
  const sitemapText = await sitemapResponse?.text();
  expect(sitemapText).toContain('<urlset');
  expect(sitemapText).toContain('/cv-maker');
  const robotsResponse = await page.goto('/robots.txt');
  expect(robotsResponse?.ok()).toBeTruthy();
  expect(await robotsResponse?.text()).toContain('Sitemap:');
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

test('organizing PDF pages preserves orientation by default', async ({ page }) => {
  await page.goto('/pdf/organize');
  await uploadPdf(page, await samplePdf(2));
  await expect(page.locator('#pdf-rotation')).toHaveValue('0');
  await page.locator('#page-sequence').fill('2,1');
  await page.getByRole('button', { name: 'Organize PDF pages', exact: true }).click();
  await expect(page.getByText('Ready to download', { exact: true })).toBeVisible();
  const { bytes } = await download(page, 'Download PDF');
  const output = await PDFDocument.load(bytes);
  expect(output.getPage(0).getRotation().angle).toBe(0);
  expect(output.getPage(1).getRotation().angle).toBe(0);
  expect(output.getPage(0).getSize()).toEqual({ width: 301, height: 401 });
  expect(output.getPage(1).getSize()).toEqual({ width: 300, height: 400 });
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

test('box and highlight crop overlays stay aligned and support moving', async ({ page }) => {
  await page.goto('/image/crop');
  await page.locator('input[type=file]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: await samplePng(page) });
  const stage = page.locator('.image-edit-stage');
  const selection = page.locator('.crop-selection');
  await expect(stage).toBeVisible();
  await expect(selection).toBeVisible();

  async function expectAligned() {
    const stageBox = await stage.boundingBox();
    const selectionBox = await selection.boundingBox();
    if (!stageBox || !selectionBox) throw new Error('Crop boxes must have layout bounds');
    const x = Number(await page.locator('#crop-x').inputValue());
    const y = Number(await page.locator('#crop-y').inputValue());
    const width = Number(await page.locator('#crop-width').inputValue());
    const height = Number(await page.locator('#crop-height').inputValue());
    expect(selectionBox.x).toBeCloseTo(stageBox.x + stageBox.width * x / 100, 0);
    expect(selectionBox.y).toBeCloseTo(stageBox.y + stageBox.height * y / 100, 0);
    expect(selectionBox.width).toBeCloseTo(stageBox.width * width / 100, 0);
    expect(selectionBox.height).toBeCloseTo(stageBox.height * height / 100, 0);
  }

  await expectAligned();
  const originalWidth = await page.locator('#crop-width').inputValue();
  const originalHeight = await page.locator('#crop-height').inputValue();
  const originalX = await page.locator('#crop-x').inputValue();
  const slider = page.locator('#image-preview-size');
  await slider.focus();
  await slider.press('Home');
  for (let index = 0; index < 10; index += 1) await slider.press('ArrowRight');
  await expect(slider).toHaveValue('50');
  await expectAligned();

  await selection.scrollIntoViewIfNeeded();
  const box = await selection.boundingBox();
  if (!box) throw new Error('Crop selection has no bounds');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2 + 10, { steps: 4 });
  await page.mouse.up();
  expect(await page.locator('#crop-x').inputValue()).not.toBe(originalX);
  expect(await page.locator('#crop-width').inputValue()).toBe(originalWidth);
  expect(await page.locator('#crop-height').inputValue()).toBe(originalHeight);
  await expectAligned();

  await page.locator('#crop-method').selectOption('highlight');
  await expect(page.locator('.image-edit-preview')).toHaveClass(/crop-highlight/);
  await page.setViewportSize({ width: 900, height: 700 });
  await expectAligned();
});

test('crop dragging can continue toward off-screen image content', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.goto('/image/crop');
  await page.locator('input[type=file]').setInputFiles({ name: 'tall.png', mimeType: 'image/png', buffer: await samplePng(page, 200, 500) });
  const selection = page.locator('.crop-selection');
  await expect(selection).toBeVisible();
  await selection.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await page.evaluate(() => window.scrollBy(0, -100));
  const box = await selection.boundingBox();
  if (!box) throw new Error('Crop selection has no bounds');
  const visibleTop = Math.max(0, box.y);
  const visibleBottom = Math.min(600, box.y + box.height);
  const startX = box.x + box.width / 2;
  const startY = (visibleTop + visibleBottom) / 2;
  const beforeY = Number(await page.locator('#crop-y').inputValue());
  const beforeScroll = await page.evaluate(() => window.scrollY);
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX, 590, { steps: 3 });
  await page.mouse.move(startX, 750, { steps: 3 });
  await page.mouse.up();
  expect(Number(await page.locator('#crop-y').inputValue())).toBeGreaterThan(beforeY);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(beforeScroll);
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
  await uploadPdf(page, await samplePdf(2));
  await page.getByRole('button', { name: 'Recognize text', exact: true }).click();
  const text = page.locator('textarea').first();
  await expect(text).toHaveValue(/ApplyKit OCR smoke test/, { timeout: 180_000 });
  await expect(page.getByText(/This document has 2 recognized pages/)).toBeVisible();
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

test('US photo preset checks numbers and recovers from automatic estimation with a paid-pack gate', async ({ page }) => {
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
  await expect(page.getByText('Preview ready — full pack requires authorization', { exact: true })).toBeVisible();
  await expect(page.getByText('Numeric output checks passed', { exact: true })).toBeVisible();
  await expect(page.locator('.photo-result-meta')).toContainText('600 × 600 px');
  await expect(page.locator('.photo-result-meta')).toContainText('image/jpeg');
  const preview = await page.getByAltText('Processed passport photo preview').evaluate(async (image) => {
    const blob = await (await fetch((image as HTMLImageElement).src)).blob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const bitmap = await createImageBitmap(blob);
    return { width: bitmap.width, height: bitmap.height, bytes: bytes.length, type: blob.type, signature: [bytes[0], bytes[1]] };
  });
  expect(preview).toEqual({ width: 600, height: 600, bytes: preview.bytes, type: 'image/jpeg', signature: [0xff, 0xd8] });
  expect(preview.bytes).toBeLessThanOrEqual(240_000);
  const downloads: string[] = [];
  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  await expect(page.getByRole('button', { name: 'Download full passport pack', exact: true })).toBeDisabled();
  await expect(page.getByText(/Sign up to download/)).toBeVisible();
  expect(downloads).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('Seller Studio redacts locked niches, prefills research CTAs, and uses the real pack image count', async ({ page }) => {
  await page.goto('/seller/studio');
  const tabs = page.locator('.tool-tabs').first().getByRole('button');
  await expect(tabs).toHaveText(['Niche Finder', 'Seller Keyword Research', 'Listing pack', 'Mockup scene']);
  const teaserResponsePromise = page.waitForResponse((response) => response.url().includes('/api/niche/teaser') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Find curated niches', exact: true }).click();
  const teaserResponse = await teaserResponsePromise;
  const teaser = await teaserResponse.json() as { niches: Array<Record<string, unknown> & { productIdeas?: string[]; title: string }> };
  expect(teaser.niches).toHaveLength(3);
  expect(teaser.niches.slice(1).every((niche) => Object.keys(niche).sort().join(',') === 'audience,rank,title')).toBe(true);
  const wire = JSON.stringify(teaser);
  expect(wire).not.toContain('plannerTemplate');
  const first = teaser.niches[0];
  const firstProduct = first.productIdeas![0];
  const curatedProducts = [
    'Reversible linen-blend capsule tee', 'Weekly digital business planner', 'Modular fabric storage bins',
    'Personalized initial necklace (POD)', 'Printable multiplication study pack', 'Reusable coffee filter set',
    'Personalized pet bandana (POD)', 'Reusable cotton makeup pouch',
  ];
  for (const product of curatedProducts.filter((product) => !first.productIdeas!.includes(product))) {
    expect(wire).not.toContain(product);
    expect(await page.content()).not.toContain(product);
  }
  const reportCard = page.locator('.niche-report-card').first();
  await expect(reportCard).toContainText('Best platform recommendation');
  await expect(reportCard).toContainText('Selling strategy / launch plan');
  await expect(reportCard).toContainText('Free 7-day validation sprint outline');
  await expect(page.locator('[data-locked-rank]')).toHaveCount(2);
  const mockupHref = await reportCard.locator('.form-actions').getByRole('link', { name: 'Create mockups', exact: true }).getAttribute('href');
  const keywordHref = await reportCard.locator('.form-actions').getByRole('link', { name: 'Seller Keyword Research', exact: true }).getAttribute('href');
  expect(mockupHref).toContain('tab=mockup');
  expect(keywordHref).toContain('tab=keywords');
  await page.goto(mockupHref!);
  await expect(page.locator('#scene-idea')).toHaveValue(firstProduct);
  await page.goto(keywordHref!);
  await expect(page.getByRole('heading', { name: 'Free Seller Keyword Research', exact: true })).toBeVisible();
  expect(await page.locator('#seller-theme-text').inputValue()).toContain(firstProduct);
  await page.locator('.tool-tabs').first().getByRole('button', { name: 'Listing pack', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: await samplePng(page) },
    { name: 'two.png', mimeType: 'image/png', buffer: await samplePng(page) },
  ]);
  await page.getByRole('button', { name: 'Create listing preview', exact: true }).click();
  await expect(page.getByText(/Listing preview created with 2 exact-size images/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Download listing pack — 1 credit, Seller Pro, or email access \(2 images\)/ })).toBeVisible();
});

test('Seller keyword studio generates ideas, analyzes bulk lists, and exports labeled CSV files', async ({ page }) => {
  await page.goto('/seller/studio?tab=keywords&keyword=cotton%20tote&themes=organic%20cotton');
  await expect(page.locator('#keyword-idea-seed')).toHaveValue('cotton tote');
  await expect(page.locator('#keyword-idea-themes')).toHaveValue('organic cotton');
  await page.getByRole('button', { name: 'Generate keyword ideas', exact: true }).click();
  const ideaRows = page.locator('.keyword-idea-results tbody tr');
  await expect(ideaRows.first()).toBeVisible();
  expect(await ideaRows.count()).toBeGreaterThan(5);

  const ideaDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export ideas CSV', exact: true }).click();
  const ideaDownload = await ideaDownloadPromise;
  expect(ideaDownload.suggestedFilename()).toBe('applykit-keyword-ideas.csv');
  const ideaPath = await ideaDownload.path();
  if (!ideaPath) throw new Error('Keyword ideas CSV has no local path');
  const ideaCsv = await readFile(ideaPath, 'utf8');
  expect(ideaCsv).toContain('ApplyKit editorial template');
  expect(ideaCsv).toContain('intent_hint');
  expect(ideaCsv).not.toContain('search_volume');

  await page.locator('#keyword-bulk-input').fill('cotton tote\nbuy cotton tote');
  await page.getByRole('button', { name: 'Analyze keyword list', exact: true }).click();
  const bulkCard = page.locator('.keyword-studio-card').last();
  await expect(bulkCard.locator('tbody tr')).toHaveCount(2);
  await expect(bulkCard).toContainText('Transactional');
  const analysisDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export analysis CSV', exact: true }).click();
  const analysisDownload = await analysisDownloadPromise;
  expect(analysisDownload.suggestedFilename()).toBe('applykit-keyword-analysis.csv');
  const analysisPath = await analysisDownload.path();
  if (!analysisPath) throw new Error('Keyword analysis CSV has no local path');
  const analysisCsv = await readFile(analysisPath, 'utf8');
  expect(analysisCsv).toContain('ApplyKit local heuristic');
  expect(analysisCsv).toContain('Transactional');
  expect(analysisCsv).not.toContain('keyword_difficulty');
});

test('background removal offers reviewed local color removal without an AI gate', async ({ page }) => {
  await page.goto('/background-remover');
  await expect(page.getByText('Local background tools', { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('AI background-removal gate remains');
  await expect(page.locator('input[type=file]')).toHaveCount(1);
  const button = page.getByRole('button', { name: 'Remove selected background color', exact: true });
  await expect(button).toBeDisabled();
  await page.locator('input[type=file]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: await samplePng(page) });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByText('Solid-color background removed locally. Review the transparent edges before downloading.', { exact: true })).toBeVisible();
});

test('Brand Kit previews the logo and exports complete local assets', async ({ page }) => {
  await page.goto('/brand-kit');
  await page.locator('#brand-name').fill('Example Shop');
  await page.locator('#brand-primary').fill('#112233');
  await page.locator('input[type=file]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: await samplePng(page) });
  await expect(page.getByAltText('Brand logo preview')).toBeVisible();
  await expect(page.getByAltText('Favicon preview')).toBeVisible();
  const { bytes } = await download(page, 'Download Brand Kit ZIP');
  const zip = await JSZip.loadAsync(bytes);
  for (const name of ['logo/sample.png', 'logo/brand-mark.svg', 'favicon.ico', 'favicon.png', 'favicon/favicon.ico', 'favicon/favicon.png', 'favicon/favicon.svg', 'brand.css', 'colors.json', 'brand.json', 'README.txt']) {
    expect(zip.file(name), name).not.toBeNull();
  }
  const png = await zip.file('favicon/favicon.png')!.async('uint8array');
  expect(Array.from(png.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const dimensions = await page.evaluate(async (encoded) => {
    const response = await fetch(`data:image/png;base64,${encoded}`);
    const bitmap = await createImageBitmap(await response.blob());
    return { width: bitmap.width, height: bitmap.height };
  }, Buffer.from(png).toString('base64'));
  expect(dimensions).toEqual({ width: 64, height: 64 });
  const ico = await zip.file('favicon.ico')!.async('uint8array');
  expect(ico[2]).toBe(1);
  expect(ico[6]).toBe(64);
  expect(Array.from(ico.slice(22, 30))).toEqual(Array.from(png.slice(0, 8)));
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

test('application bundle keeps the exact two-document contract and guest download gate', async ({ page }) => {
  await page.goto('/application-bundle');
  await expect(page.getByRole('heading', { name: 'Download your application bundle', exact: true })).toBeVisible();
  const contents = page.getByText(/The ZIP contains exactly/);
  await expect(contents).toContainText('cv.pdf');
  await expect(contents).toContainText('cover-letter.pdf');
  await expect(contents).toContainText('does not add photos, a README, or a free third document');
  await expect(page.getByText(/2 credits total without a Pass/)).toBeVisible();
  await expect(page.getByText(/0 extra with a Job-Search Pass/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download CV + cover-letter ZIP', exact: true })).toBeDisabled();
  await expect(page.getByText(/Sign up to download/)).toBeVisible();
});

test('CV template cards and live preview use the same profile content with a paid-download gate', async ({ page }) => {
  await page.goto('/cv-maker');
  await page.getByLabel('Full name', { exact: true }).fill('Ada Lovelace');
  await page.getByLabel('Professional headline', { exact: true }).fill('Computational pioneer');
  await page.getByLabel('Profile summary', { exact: true }).fill('A profile used to verify the shared CV layout.');
  const cards = page.locator('.cv-template-card');
  await expect(cards).toHaveCount(12);
  await expect(page.locator('.cv-document-mini')).toHaveCount(12);
  await expect(cards.first()).toContainText('Ada Lovelace');
  await expect(cards.first()).toContainText('Computational pioneer');
  await cards.nth(4).click();
  await expect(page.locator('#cv-template')).toHaveValue('modern-sidebar');
  const livePreview = page.locator('.cv-preview .cv-document');
  await expect(livePreview).toHaveAttribute('data-cv-template', 'modern-sidebar');
  await expect(livePreview).toContainText('Ada Lovelace');
  await expect(livePreview).toContainText('A profile used to verify the shared CV layout.');
  const downloads: string[] = [];
  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  await expect(page.getByRole('button', { name: /Download CV — 1 credit/ })).toBeDisabled();
  await expect(page.getByText(/Sign up to download/)).toBeVisible();
  expect(downloads).toEqual([]);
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
