'use client';

import { useState } from 'react';
import { PaidExportButton } from '@/components/paid-export-button';
import type { PaidTool } from '@/src/lib/monetization';
import { downloadBlob } from '@/lib/image';
import {
  OUTPUT_FORMAT_LABELS,
  OUTPUT_FORMATS,
  buildOutputBundle,
  normalizeOutputFormats,
  outputBundleFilename,
  type OutputDocument,
  type OutputFormat,
} from '@/lib/output-export';

/**
 * ONE reusable download-format dropdown for deterministic tool outputs:
 * PDF / Word (DOCX) / Image (PNG) / Text (.txt), multi-select with a minimum
 * of one and a maximum of two formats and a clear validation message. Two
 * formats are delivered as one ZIP. Charging stays per unit, never per
 * format: paid tools run the same entitlement check they always did, and the
 * selected formats never change the price.
 */
export function OutputFormatPicker({ document: output, buildPdf, paid }: {
  document: OutputDocument;
  /** Custom primary builder (e.g. printable flashcard deck PDF). */
  buildPdf?: () => Promise<Blob>;
  /** When set, the download runs the paid tool's server-side entitlement check. */
  paid?: { tool: PaidTool; label: string; busyLabel?: string; documentName: string; revision: string };
}) {
  const [open, setOpen] = useState(false);
  const [formats, setFormats] = useState<OutputFormat[]>(['pdf']);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  function toggle(format: OutputFormat) {
    setError(''); setNotice('');
    setFormats((current) => {
      if (current.includes(format)) {
        if (current.length === 1) {
          setError('Choose at least 1 download format — keep one selected.');
          return current;
        }
        return current.filter((item) => item !== format);
      }
      if (current.length >= 2) {
        setError('Choose at most 2 download formats — deselect one first.');
        return current;
      }
      return OUTPUT_FORMATS.filter((item) => item === format || current.includes(item));
    });
  }

  async function download() {
    setError(''); setNotice('');
    let selected: OutputFormat[];
    try {
      selected = normalizeOutputFormats(formats);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Choose at least 1 download format.');
      return;
    }
    setBusy(true);
    try {
      const primary = buildPdf && selected.includes('pdf') ? await buildPdf() : undefined;
      let blob: Blob;
      let filename: string;
      if (primary && selected.length === 1) {
        blob = primary;
        filename = `${output.slug}.pdf`;
      } else {
        blob = await buildOutputBundle(selected, output);
        filename = outputBundleFilename(output.slug, selected);
      }
      downloadBlob(blob, filename);
      setNotice(`Downloaded ${selected.map((format) => OUTPUT_FORMAT_LABELS[format]).join(' + ')}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The download could not be created.');
    } finally {
      setBusy(false);
    }
  }

  const summary = formats.map((format) => OUTPUT_FORMAT_LABELS[format]).join(' + ');
  return <div className="output-format-picker">
    <div className="output-format-row">
      <div className="field">
        <div className="field-label-row"><label htmlFor={`formats-${output.slug}`}>Download formats (choose 1–2)</label></div>
        <div className="output-format-dropdown">
          <button type="button" className="button button-secondary" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
            {summary} ▾
          </button>
          {open ? <ul className="output-format-menu" role="listbox" aria-label="Download formats">
            {OUTPUT_FORMATS.map((format) => <li key={format}>
              <label className="checkbox-row">
                <input type="checkbox" checked={formats.includes(format)} onChange={() => toggle(format)} />
                {OUTPUT_FORMAT_LABELS[format]}
              </label>
            </li>)}
          </ul> : null}
        </div>
        <small>One file per format; two formats arrive as a ZIP. A charged tool stays one charge regardless of formats.</small>
      </div>
      {paid ? <PaidExportButton
        tool={paid.tool}
        label={paid.label}
        busyLabel={paid.busyLabel}
        confirmBeforeCharge
        documentName={paid.documentName}
        revision={paid.revision}
        disabled={busy}
        getOutput={async () => {
          const selected = normalizeOutputFormats(formats);
          const primary = buildPdf && selected.includes('pdf') ? await buildPdf() : undefined;
          if (primary && selected.length === 1) return { blob: primary, filename: `${output.slug}.pdf` };
          return { blob: await buildOutputBundle(selected, output), filename: outputBundleFilename(output.slug, selected) };
        }}
      /> : <button className="button button-primary" type="button" onClick={() => void download()} disabled={busy}>{busy ? 'Preparing…' : 'Download'}</button>}
    </div>
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
  </div>;
}
