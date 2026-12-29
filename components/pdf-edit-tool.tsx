'use client';

import Link from 'next/link';
import { useEffect, useState, type DragEvent } from 'react';
import { PdfPreview, PdfPageGallery, usePdfPreviewPages } from '@/components/pdf-preview';
import { downloadBlob, formatBytes } from '@/lib/image';
import { fileNameWithoutExtension } from '@/lib/format';
import {
  addPdfPageNumbers,
  addPdfWatermark,
  getPdfPageCount,
  parsePageSequence,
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
  const [rotation, setRotation] = useState(mode === 'rotate' ? '90' : '0');
  const [pageRange, setPageRange] = useState('');
  const [sequence, setSequence] = useState('');
  const [pageOrder, setPageOrder] = useState<number[]>([]);
  const [keptPages, setKeptPages] = useState<number[]>([]);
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
  const sourcePreview = usePdfPreviewPages(file, mode === 'organize' ? 60 : 12);

  useEffect(() => {
    setRotation(mode === 'rotate' ? '90' : '0');
  }, [mode]);

  function resetOrganize(count: number) {
    const order = Array.from({ length: count }, (_, index) => index + 1);
    setPageOrder(order);
    setKeptPages(order);
    setSequence('');
  }

  async function chooseFile(selected: File | undefined) {
    setError(''); setResult(null);
    if (!selected) {
      setFile(null); setPageCount(0); resetOrganize(0); return;
    }
    if (selected.type !== 'application/pdf' && !selected.name.toLowerCase().endsWith('.pdf')) {
      setFile(null); setPageCount(0); resetOrganize(0); setError('Choose a PDF file.'); return;
    }
    if (selected.size > 25 * 1024 * 1024) {
      setFile(null); setPageCount(0); resetOrganize(0); setError('Choose a PDF smaller than 25 MB.'); return;
    }
    setFile(selected);
    try {
      const count = await getPdfPageCount(selected);
      setPageCount(count);
      resetOrganize(count);
    } catch {
      setFile(null); setPageCount(0); resetOrganize(0); setError('This PDF could not be read. It may be encrypted or damaged.');
    }
  }

  function updateSequence(value: string) {
    setSequence(value);
    if (!pageCount) return;
    try {
      const parsed = parsePageSequence(value, pageCount);
      setKeptPages(parsed);
      setPageOrder((current) => {
        const base = current.length ? current : Array.from({ length: pageCount }, (_, index) => index + 1);
        return [...parsed, ...base.filter((page) => !parsed.includes(page))];
      });
    } catch {
      // Let the final processing step show a useful validation error while the
      // visitor is still typing a range or page number.
    }
  }

  function toggleKeep(pageNumber: number) {
    const next = keptPages.includes(pageNumber)
      ? keptPages.filter((page) => page !== pageNumber)
      : [...keptPages, pageNumber];
    setKeptPages(next);
    setSequence(pageOrder.filter((page) => next.includes(page)).join(','));
  }

  function updateOrder(next: number[]) {
    setPageOrder(next);
    setSequence(next.filter((page) => keptPages.includes(page)).join(','));
  }

  function movePage(dragged: number, target: number) {
    if (dragged === target || !pageOrder.includes(dragged) || !pageOrder.includes(target)) return;
    const next = [...pageOrder];
    const from = next.indexOf(dragged);
    next.splice(from, 1);
    next.splice(next.indexOf(target), 0, dragged);
    updateOrder(next);
  }

  function moveBy(pageNumber: number, direction: -1 | 1) {
    const index = pageOrder.indexOf(pageNumber);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= pageOrder.length) return;
    const next = [...pageOrder];
    [next[index], next[target]] = [next[target], next[index]];
    updateOrder(next);
  }

  function dropPage(event: DragEvent<HTMLDivElement>, target: number) {
    event.preventDefault();
    const dragged = Number(event.dataTransfer.getData('text/applykit-page'));
    if (Number.isInteger(dragged)) movePage(dragged, target);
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
      <div className="tool-tabs"><Link href="/pdf/merge">Merge</Link><Link href="/pdf/split">Split</Link><Link href="/pdf/compress">Rewrite</Link><Link className={mode === 'rotate' ? 'active' : ''} href="/pdf/rotate">Rotate</Link><Link className={mode === 'organize' ? 'active' : ''} href="/pdf/organize">Organize / Rearrange</Link><Link className={mode === 'watermark' ? 'active' : ''} href="/pdf/watermark">Watermark</Link><Link className={mode === 'page-numbers' ? 'active' : ''} href="/pdf/page-numbers">Page numbers</Link><Link className={mode === 'redact' ? 'active' : ''} href="/pdf/redact">Redact</Link><Link href="/pdf/ocr">OCR</Link></div>
      <div className="grid-2">
        <section className="card">
          <h2>{titles[mode]}</h2>
          <p className="small">Processing stays in your browser. The source PDF is not uploaded to ApplyKit or a processing API.</p>
          <label className="upload-zone"><strong>{file ? file.name : 'Choose a PDF'}</strong><span>PDF up to 25 MB; encrypted PDFs are not supported</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => void chooseFile(event.target.files?.[0])} /></label>
          {file ? <p className="small muted">{formatBytes(file.size)}{pageCount ? ` · ${pageCount} page${pageCount === 1 ? '' : 's'}` : ''}</p> : null}

          {(mode === 'rotate' || mode === 'organize') ? <div className="field"><label htmlFor="pdf-rotation">{mode === 'organize' ? 'Rotation (optional)' : 'Rotation'}</label><select id="pdf-rotation" value={rotation} onChange={(event) => setRotation(event.target.value)}><option value="0">No rotation</option><option value="90">90° clockwise</option><option value="180">180°</option><option value="270">90° counterclockwise</option></select></div> : null}
          {mode === 'rotate' ? <div className="field"><label htmlFor="rotate-pages">Pages (optional)</label><input id="rotate-pages" value={pageRange} onChange={(event) => setPageRange(event.target.value)} placeholder="All pages, or example: 1-3, 5" /><small>Leave blank to rotate every page.</small></div> : null}
          {mode === 'organize' ? <>
            <div className="field"><label htmlFor="page-sequence">Page order / pages to keep</label><textarea id="page-sequence" rows={3} value={sequence} onChange={(event) => updateSequence(event.target.value)} placeholder="Example: 3,1,2 or leave blank for original order" /><small>Comma-separated pages or ranges. Omitted pages are removed; duplicates are rejected. Drag thumbnails or use the move buttons to arrange pages.</small></div>
            <div className="form-actions"><button type="button" className="button button-secondary" onClick={() => resetOrganize(pageCount)} disabled={!pageCount}>Reset page order</button></div>
            {pageCount ? <div className="chronology-editor"><h3>Rearrange PDF pages chronology</h3><p className="small muted">Click Earlier or Later to edit the reading order, or drag the preview thumbnails.</p><ol className="chronology-list">{pageOrder.map((pageNumber, index) => <li key={`chronology-${pageNumber}`}><span>{index + 1}. Page {pageNumber}{keptPages.includes(pageNumber) ? '' : ' (removed)'}</span><span><button type="button" className="button button-secondary" aria-label={`Chronology move page ${pageNumber} earlier`} disabled={index === 0} onClick={() => moveBy(pageNumber, -1)}>Earlier</button><button type="button" className="button button-secondary" aria-label={`Chronology move page ${pageNumber} later`} disabled={index === pageOrder.length - 1} onClick={() => moveBy(pageNumber, 1)}>Later</button></span></li>)}</ol></div> : null}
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
          {mode === 'organize' ? <div className="notice">Organizing can remove omitted pages. Review the page sequence and rendered output before downloading.</div> : null}
          {mode === 'watermark' ? <div className="notice">This adds a visible watermark; it does not remove existing content or provide redaction.</div> : null}
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
          <div className="form-actions"><button className="button button-primary" type="button" onClick={process} disabled={!file || busy || !pageCount}>{busy ? 'Processing…' : titles[mode]}</button><button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download PDF</button></div>
        </section>
        <section className="card pdf-preview-card">
          <h2>Source &amp; output preview</h2>
          {sourcePreview.busy ? <p className="small muted" role="status">Rendering source pages…</p> : null}
          {sourcePreview.error ? <div className="notice notice-error" role="alert">{sourcePreview.error}</div> : null}
          {mode === 'organize' && file ? <div className="organize-page-grid" aria-label="Draggable PDF pages">
            {pageOrder.map((pageNumber, index) => {
              const page = sourcePreview.pages[pageNumber - 1];
              return <div
                className={`organize-page-card ${keptPages.includes(pageNumber) ? '' : 'page-excluded'}`}
                key={pageNumber}
                draggable
                onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/applykit-page', String(pageNumber)); }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => dropPage(event, pageNumber)}
              >
                {page ? <img src={page.url} alt={`Page ${pageNumber}`} /> : <div className="preview-placeholder">Page {pageNumber}</div>}
                <div className="organize-page-meta"><strong>Page {pageNumber}</strong><label className="checkbox-row"><input type="checkbox" checked={keptPages.includes(pageNumber)} onChange={() => toggleKeep(pageNumber)} /> Keep</label></div>
                <div className="organize-page-actions"><button type="button" className="button button-secondary" disabled={index === 0} onClick={() => moveBy(pageNumber, -1)} aria-label={`Move page ${pageNumber} earlier`}>←</button><button type="button" className="button button-secondary" disabled={index === pageOrder.length - 1} onClick={() => moveBy(pageNumber, 1)} aria-label={`Move page ${pageNumber} later`}>→</button></div>
              </div>;
            })}
          </div> : <PdfPageGallery pages={sourcePreview.pages} label="Source PDF" />}
          {!file ? <div className="preview-wrap"><div className="preview-placeholder">Choose a PDF to see rendered page previews.</div></div> : null}
          <div className="divider" />
          <h3>Processed output</h3>
          {result ? <><div className="notice notice-success"><strong>Ready to download</strong><p className="small">{formatBytes(result.size)} · application/pdf</p></div><PdfPreview blob={result} label="Processed PDF" /></> : <p className="small muted">Process the PDF to see its output preview here.</p>}
          <p className="small muted">Review the output in a PDF reader before sharing it. No source file or document text is sent to a server by this tool.</p>
        </section>
      </div>
    </div>
  );
}
