'use client';

import Link from 'next/link';
import { useState } from 'react';
import { downloadBlob, formatBytes } from '@/lib/image';
import { fileNameWithoutExtension } from '@/lib/format';
import {
  addPdfPageNumbers,
  addPdfWatermark,
  getPdfPageCount,
  redactPdf,
  organizePdf,
  rotatePdf,
  type PageNumberPosition,
  type WatermarkPosition,
} from '@/lib/pdf-edit';

export type PdfEditMode = 'rotate' | 'organize' | 'watermark' | 'page-numbers' | 'redact';

const titles: Record<PdfEditMode, string> = {
  rotate: 'Rotate PDF',
  organize: 'Organize PDF pages',
  watermark: 'Add PDF watermark',
  'page-numbers': 'Add page numbers',
  redact: 'Permanently redact PDF',
};

export function PdfEditTool({ mode }: { mode: PdfEditMode }) {
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [result, setResult] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rotation, setRotation] = useState('90');
  const [pageRange, setPageRange] = useState('');
  const [sequence, setSequence] = useState('');
  const [blankAfter, setBlankAfter] = useState(false);
  const [watermark, setWatermark] = useState('ApplyKit');
  const [fontSize, setFontSize] = useState('42');
  const [opacity, setOpacity] = useState('18');
  const [angle, setAngle] = useState('45');
  const [watermarkPosition, setWatermarkPosition] = useState<WatermarkPosition>('center');
  const [startNumber, setStartNumber] = useState('1');
  const [numberSize, setNumberSize] = useState('10');
  const [numberPosition, setNumberPosition] = useState<PageNumberPosition>('bottom-center');
  const [redactionPage, setRedactionPage] = useState('1');
  const [redactionX, setRedactionX] = useState('10');
  const [redactionY, setRedactionY] = useState('10');
  const [redactionWidth, setRedactionWidth] = useState('80');
  const [redactionHeight, setRedactionHeight] = useState('20');
  const [redactionColor, setRedactionColor] = useState<'white' | 'black'>('white');

  async function chooseFile(selected: File | undefined) {
    setError(''); setResult(null);
    if (!selected) { setFile(null); setPageCount(0); return; }
    if (selected.type !== 'application/pdf' && !selected.name.toLowerCase().endsWith('.pdf')) {
      setFile(null); setError('Choose a PDF file.'); return;
    }
    if (selected.size > 25 * 1024 * 1024) { setFile(null); setError('Choose a PDF smaller than 25 MB.'); return; }
    setFile(selected);
    try { setPageCount(await getPdfPageCount(selected)); }
    catch { setFile(null); setPageCount(0); setError('This PDF could not be read. It may be encrypted or damaged.'); }
  }

  async function process() {
    if (!file) return;
    setBusy(true); setError(''); setResult(null);
    try {
      let blob: Blob;
      if (mode === 'rotate') blob = await rotatePdf(file, Number(rotation), pageRange);
      else if (mode === 'organize') blob = await organizePdf(file, sequence, { rotation: Number(rotation), addBlankPageAfterEach: blankAfter });
      else if (mode === 'watermark') blob = await addPdfWatermark(file, {
        text: watermark,
        fontSize: Number(fontSize),
        opacity: Number(opacity) / 100,
        angle: Number(angle),
        position: watermarkPosition,
      });
      else if (mode === 'page-numbers') blob = await addPdfPageNumbers(file, {
        startNumber: Number(startNumber),
        fontSize: Number(numberSize),
        position: numberPosition,
      });
      else blob = await redactPdf(file, [{
        pageNumber: Number(redactionPage),
        x: Number(redactionX) / 100,
        y: Number(redactionY) / 100,
        width: Number(redactionWidth) / 100,
        height: Number(redactionHeight) / 100,
        color: redactionColor,
      }]);
      setResult(blob);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The PDF could not be processed.');
    } finally { setBusy(false); }
  }

  function save() {
    if (!result || !file) return;
    const suffix = mode === 'rotate' ? 'rotated' : mode === 'organize' ? 'organized' : mode === 'watermark' ? 'watermarked' : mode === 'page-numbers' ? 'numbered' : 'redacted';
    downloadBlob(result, `${fileNameWithoutExtension(file.name)}-${suffix}.pdf`);
  }

  return (
    <div>
      <div className="tool-tabs"><Link href="/pdf/merge">Merge</Link><Link href="/pdf/split">Split</Link><Link href="/pdf/compress">Rewrite</Link><Link className={mode === 'rotate' ? 'active' : ''} href="/pdf/rotate">Rotate</Link><Link className={mode === 'organize' ? 'active' : ''} href="/pdf/organize">Organize</Link><Link className={mode === 'watermark' ? 'active' : ''} href="/pdf/watermark">Watermark</Link><Link className={mode === 'page-numbers' ? 'active' : ''} href="/pdf/page-numbers">Page numbers</Link><Link className={mode === 'redact' ? 'active' : ''} href="/pdf/redact">Redact</Link><Link href="/pdf/ocr">OCR</Link></div>
      <div className="grid-2">
        <section className="card">
          <h2>{titles[mode]}</h2>
          <p className="small">Processing stays in your browser. The source PDF is not uploaded to ApplyKit or a processing API.</p>
          <label className="upload-zone"><strong>{file ? file.name : 'Choose a PDF'}</strong><span>PDF up to 25 MB; encrypted PDFs are not supported</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => chooseFile(event.target.files?.[0])} /></label>
          {file ? <p className="small muted">{formatBytes(file.size)}{pageCount ? ` · ${pageCount} page${pageCount === 1 ? '' : 's'}` : ''}</p> : null}

          {(mode === 'rotate' || mode === 'organize') ? <div className="field"><label htmlFor="pdf-rotation">Rotation</label><select id="pdf-rotation" value={rotation} onChange={(event) => setRotation(event.target.value)}><option value="0">No rotation</option><option value="90">90° clockwise</option><option value="180">180°</option><option value="270">90° counterclockwise</option></select></div> : null}
          {mode === 'rotate' ? <div className="field"><label htmlFor="rotate-pages">Pages (optional)</label><input id="rotate-pages" value={pageRange} onChange={(event) => setPageRange(event.target.value)} placeholder="All pages, or example: 1-3, 5" /><small>Leave blank to rotate every page.</small></div> : null}
          {mode === 'organize' ? <>
            <div className="field"><label htmlFor="page-sequence">Page order / pages to keep</label><textarea id="page-sequence" rows={3} value={sequence} onChange={(event) => setSequence(event.target.value)} placeholder="Example: 3,1,2 or leave blank for original order" /><small>Comma-separated pages or ranges. Omitted pages are removed; duplicates are rejected. Blank pages can be inserted after each kept page.</small></div>
            <label className="checkbox-row"><input type="checkbox" checked={blankAfter} onChange={(event) => setBlankAfter(event.target.checked)} /> Add a blank page after each kept page</label>
          </> : null}
          {mode === 'watermark' ? <>
            <div className="field"><label htmlFor="watermark-text">Watermark text</label><input id="watermark-text" value={watermark} onChange={(event) => setWatermark(event.target.value)} maxLength={120} /></div>
            <div className="form-row"><div className="field"><label htmlFor="watermark-size">Font size</label><input id="watermark-size" type="number" min="6" max="144" value={fontSize} onChange={(event) => setFontSize(event.target.value)} /></div><div className="field"><label htmlFor="watermark-opacity">Opacity (%)</label><input id="watermark-opacity" type="number" min="5" max="100" value={opacity} onChange={(event) => setOpacity(event.target.value)} /></div></div>
            <div className="form-row"><div className="field"><label htmlFor="watermark-angle">Angle</label><input id="watermark-angle" type="number" value={angle} onChange={(event) => setAngle(event.target.value)} /></div><div className="field"><label htmlFor="watermark-position">Position</label><select id="watermark-position" value={watermarkPosition} onChange={(event) => setWatermarkPosition(event.target.value as WatermarkPosition)}><option value="center">Center</option><option value="top-left">Top left</option><option value="top-right">Top right</option><option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option></select></div></div>
          </> : null}
          {mode === 'page-numbers' ? <>
            <div className="form-row"><div className="field"><label htmlFor="page-start">Starting number</label><input id="page-start" type="number" min="0" value={startNumber} onChange={(event) => setStartNumber(event.target.value)} /></div><div className="field"><label htmlFor="page-number-size">Font size</label><input id="page-number-size" type="number" min="6" max="72" value={numberSize} onChange={(event) => setNumberSize(event.target.value)} /></div></div>
            <div className="field"><label htmlFor="page-number-position">Position</label><select id="page-number-position" value={numberPosition} onChange={(event) => setNumberPosition(event.target.value as PageNumberPosition)}><option value="bottom-center">Bottom center</option><option value="bottom-right">Bottom right</option><option value="top-center">Top center</option></select></div>
          </> : null}
          {mode === 'redact' ? <>
            <div className="field"><label htmlFor="redaction-page">Page to redact</label><input id="redaction-page" type="number" min="1" max={pageCount || 1} value={redactionPage} onChange={(event) => setRedactionPage(event.target.value)} /></div>
            <div className="form-row"><div className="field"><label htmlFor="redaction-x">X (%)</label><input id="redaction-x" type="number" min="0" max="100" value={redactionX} onChange={(event) => setRedactionX(event.target.value)} /></div><div className="field"><label htmlFor="redaction-y">Y (%)</label><input id="redaction-y" type="number" min="0" max="100" value={redactionY} onChange={(event) => setRedactionY(event.target.value)} /></div></div>
            <div className="form-row"><div className="field"><label htmlFor="redaction-width">Width (%)</label><input id="redaction-width" type="number" min="1" max="100" value={redactionWidth} onChange={(event) => setRedactionWidth(event.target.value)} /></div><div className="field"><label htmlFor="redaction-height">Height (%)</label><input id="redaction-height" type="number" min="1" max="100" value={redactionHeight} onChange={(event) => setRedactionHeight(event.target.value)} /></div></div>
            <div className="field"><label htmlFor="redaction-color">Cover color</label><select id="redaction-color" value={redactionColor} onChange={(event) => setRedactionColor(event.target.value as 'white' | 'black')}><option value="white">White</option><option value="black">Black</option></select></div>
            <div className="notice notice-warning"><strong>Permanent, flattened output</strong><p className="small">This renders every page and creates a new image-only PDF so covered text is not merely hidden. It can increase file size and remove selectable text from every page. Review the result carefully; the original file is unchanged.</p></div>
          </> : null}
          {mode === 'organize' ? <div className="notice">Organizing can remove omitted pages. Review the page sequence before downloading.</div> : null}
          {mode === 'watermark' ? <div className="notice">This adds a visible watermark; it does not remove existing content or provide redaction.</div> : null}
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
          <div className="form-actions"><button className="button button-primary" type="button" onClick={process} disabled={!file || busy || !pageCount}>{busy ? 'Processing…' : titles[mode]}</button><button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download PDF</button></div>
        </section>
        <section className="card"><h2>Output &amp; privacy</h2>{result ? <div className="notice notice-success"><strong>Ready to download</strong><p className="small">{formatBytes(result.size)} · application/pdf</p></div> : <div className="preview-wrap"><div className="preview-placeholder">Your processed PDF summary will appear here.</div></div>}<div className="divider" /><p className="small muted">Review the output in a PDF reader before sharing it. No source file or document text is sent to a server by this tool.</p></section>
      </div>
    </div>
  );
}
