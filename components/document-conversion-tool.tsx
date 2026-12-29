'use client';

import { useState } from 'react';
import { ConversionNav } from '@/components/conversion-nav';
import { PdfPreview } from '@/components/pdf-preview';
import { ZipImagePreview } from '@/components/zip-image-preview';
import { Icon } from '@/components/icons';
import { downloadBlob, formatBytes } from '@/lib/image';
import { fileNameWithoutExtension } from '@/lib/format';
import { extractDocxText, imagesToWord, textToPdf, wordToImages } from '@/lib/document-conversion';

export type DocumentConversionMode = 'word-pdf' | 'image-word' | 'word-image';

const copy: Record<DocumentConversionMode, {
  title: string;
  description: string;
  button: string;
  accept: string;
  multiple: boolean;
  extension: string;
  note: string;
}> = {
  'word-pdf': {
    title: 'Convert Word to PDF',
    description: 'Create a readable PDF from a DOCX file without uploading it.',
    button: 'Convert Word to PDF',
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    multiple: false,
    extension: 'pdf',
    note: 'This uses a simplified local text rendering with embedded Unicode fonts. Complex Word layout, tables, and embedded images may not be preserved; review the PDF before sharing.',
  },
  'image-word': {
    title: 'Create a Word document from images',
    description: 'Embed one or more images in a new DOCX file, entirely in your browser.',
    button: 'Convert image to DOCX',
    accept: 'image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp',
    multiple: true,
    extension: 'docx',
    note: 'Images are normalized to PNG and embedded in the DOCX. No text is inferred from the images.',
  },
  'word-image': {
    title: 'Convert Word to page images',
    description: 'Create a ZIP of page images from a simplified local rendering of a DOCX.',
    button: 'Convert Word to images',
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    multiple: false,
    extension: 'zip',
    note: 'Text-based DOCX files are rendered as page images. If a DOCX has images but no readable text, their embedded images are exported instead. Review every page; original Word layout is not preserved.',
  },
};

export function DocumentConversionTool({ mode }: { mode: DocumentConversionMode }) {
  const [files, setFiles] = useState<File[]>([]);
  const [result, setResult] = useState<Blob | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewZip, setPreviewZip] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = copy[mode];
  const href = mode === 'word-pdf' ? '/word-to-pdf' : mode === 'image-word' ? '/image-to-word' : '/word-to-image';

  function chooseFiles(selected: FileList | null) {
    const next = selected ? Array.from(selected) : [];
    setFiles(options.multiple ? next.slice(0, 20) : next.slice(0, 1));
    setResult(null); setPreviewText(''); setPreviewBlob(null); setPreviewZip(null); setError('');
  }

  async function process() {
    if (!files.length) return;
    setBusy(true); setError(''); setResult(null); setPreviewText(''); setPreviewBlob(null); setPreviewZip(null);
    try {
      if (mode === 'word-pdf') {
        const sourceText = await extractDocxText(files[0]);
        setPreviewText(sourceText);
        const pdf = await textToPdf(sourceText);
        setPreviewBlob(pdf);
        setResult(pdf);
      } else if (mode === 'image-word') {
        const docx = await imagesToWord(files);
        setPreviewZip(docx);
        setResult(docx);
      } else {
        const images = await wordToImages(files[0]);
        setPreviewText('The DOCX was converted locally. Review the downloaded page images; image-only DOCX files use their embedded images when no text is available.');
        setPreviewZip(images);
        setResult(images);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The document could not be converted.');
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!result || !files.length) return;
    const base = fileNameWithoutExtension(files[0].name) || 'applykit-document';
    downloadBlob(result, `${base}.${options.extension}`);
  }

  return (
    <div>
      <ConversionNav active={href} />
      <div className="grid-2">
        <section className="card">
          <div className="card-heading-row"><div><span className="eyebrow">LOCAL CONVERSION</span><h2>{options.title}</h2></div><Icon name={mode === 'image-word' ? 'image' : mode === 'word-pdf' ? 'pdf' : 'word'} className="card-heading-icon" /></div>
          <p className="small">{options.description} Your source file stays in this browser.</p>
          <label className="upload-zone">
            <Icon name="upload" />
            <strong>{files.length ? files[0].name : `Choose ${options.multiple ? 'images' : 'a DOCX file'}`}</strong>
            <span>{options.multiple ? 'Up to 20 images; each image is processed locally' : 'DOCX files; legacy .doc files are not supported'}</span>
            <input type="file" accept={options.accept} multiple={options.multiple} onChange={(event) => chooseFiles(event.target.files)} />
          </label>
          {files.length ? <ul className="file-list">{files.map((file, index) => <li key={`${file.name}-${index}`}><span>{file.name}</span><span>{formatBytes(file.size)}</span></li>)}</ul> : null}
          <div className="notice">{options.note}</div>
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
          <div className="form-actions">
            <button className="button button-primary" type="button" onClick={process} disabled={!files.length || busy}>{busy ? 'Converting…' : options.button}</button>
            <button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download {options.extension.toUpperCase()}</button>
          </div>
        </section>
        <section className="card">
          <h2>Output &amp; privacy</h2>
          {result ? <>
            <div className="notice notice-success"><strong>Your conversion is ready</strong><div className="output-meta"><span>{formatBytes(result.size)}</span><span>{result.type || options.extension}</span></div><p className="small">Review the output before downloading or sharing it.</p></div>
            <h3>Preview</h3>
            {previewBlob ? <PdfPreview blob={previewBlob} label="Converted PDF" /> : null}
            {previewZip ? <ZipImagePreview blob={previewZip} label={mode === 'image-word' ? 'Embedded DOCX image' : 'Converted page image'} /> : null}
            {previewText ? <div className="document-preview conversion-preview">{previewText}</div> : <p className="small muted">{mode === 'image-word' ? `${files.length} image${files.length === 1 ? '' : 's'} will be embedded in the DOCX. No text is inferred.` : 'The output is packaged as a ZIP. Extract it and review every page image before sharing.'}</p>}
          </> : <div className="preview-wrap"><div className="preview-placeholder">Your converted file summary and preview will appear here.</div></div>}
          <div className="divider" />
          <h3>Browser-local processing</h3>
          <p className="small muted">No source document is uploaded to ApplyKit, Supabase, or an AI provider by this conversion tool.</p>
        </section>
      </div>
    </div>
  );
}
