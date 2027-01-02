'use client';

import Link from 'next/link';
import { useState } from 'react';
import { downloadBlob, formatBytes } from '@/lib/image';
import { protectPdf, signPdf } from '@/lib/pdf-security';

export type PdfSecurityMode = 'protect' | 'sign';

export function PdfSecurityTool({ mode }: { mode: PdfSecurityMode }) {
  const [file, setFile] = useState<File | null>(null);
  const [userPassword, setUserPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [signerName, setSignerName] = useState('');
  const [pageNumber, setPageNumber] = useState('1');
  const [signatureImage, setSignatureImage] = useState<File | null>(null);
  const [permissions, setPermissions] = useState({ printing: true, modifying: false, copying: false, annotating: false, forms: false });
  const [result, setResult] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function chooseFile(selected: File | undefined) {
    setError(''); setResult(null); setNotice('');
    if (!selected) { setFile(null); return; }
    if (selected.type !== 'application/pdf' && !selected.name.toLowerCase().endsWith('.pdf')) { setFile(null); setError('Choose a PDF file.'); return; }
    if (selected.size > 25 * 1024 * 1024) { setFile(null); setError('Choose a PDF smaller than 25 MB.'); return; }
    setFile(selected);
  }

  async function process() {
    if (!file) return;
    setBusy(true); setError(''); setNotice(''); setResult(null);
    try {
      if (mode === 'protect') {
        if (!userPassword) throw new Error('Enter a password to open the protected PDF.');
        if (userPassword !== confirmPassword) throw new Error('The password confirmation does not match.');
        setResult(await protectPdf(file, {
          userPassword,
          ownerPassword: ownerPassword || undefined,
          allowPrinting: permissions.printing,
          allowModifying: permissions.modifying,
          allowCopying: permissions.copying,
          allowAnnotating: permissions.annotating,
          allowFillingForms: permissions.forms,
        }));
        setUserPassword(''); setConfirmPassword(''); setOwnerPassword('');
        setNotice('Protected PDF created locally. Keep the password somewhere safe; ApplyKit cannot recover it.');
      } else {
        setResult(await signPdf(file, {
          signerName,
          pageNumber: Number(pageNumber),
          signatureImage: signatureImage ?? undefined,
        }));
        setNotice('Visible signature stamp added locally. This is not a cryptographic digital signature.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The PDF could not be processed. Check that it is valid and not already protected.');
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!result || !file) return;
    const base = file.name.replace(/\.pdf$/i, '') || 'document';
    downloadBlob(result, `${base}-${mode === 'protect' ? 'protected' : 'signed'}.pdf`);
  }

  return (
    <div>
      <div className="tool-tabs"><Link className={mode === 'protect' ? 'active' : ''} href="/pdf/protect">Protect</Link><Link className={mode === 'sign' ? 'active' : ''} href="/pdf/sign">Sign</Link><Link href="/pdf/merge">Merge</Link><Link href="/pdf/split">Split</Link><Link href="/pdf/compress">Rewrite</Link><Link href="/pdf/ocr">OCR</Link></div>
      <div className="grid-2">
        <section className="card">
          <h2>{mode === 'protect' ? 'Password-protect a PDF' : 'Add a visible signature'}</h2>
          <p className="small">Processing stays in your browser. {mode === 'protect' ? 'Passwords are not saved or transmitted by ApplyKit.' : 'This adds a visible stamp; it does not verify identity or create a cryptographic digital signature.'}</p>
          <label className="upload-zone"><strong>{file ? file.name : 'Choose a PDF'}</strong><span>PDF up to 25 MB; already protected PDFs are not supported</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => chooseFile(event.target.files?.[0])} /></label>
          {file ? <p className="small muted">{formatBytes(file.size)}</p> : null}
          {mode === 'protect' ? <div style={{ marginTop: 16 }}>
            <div className="form-row"><div className="field"><label htmlFor="pdf-user-password">Open password</label><input id="pdf-user-password" type="password" autoComplete="new-password" value={userPassword} onChange={(event) => setUserPassword(event.target.value)} /></div><div className="field"><label htmlFor="pdf-confirm-password">Confirm password</label><input id="pdf-confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></div></div>
            <div className="field"><label htmlFor="pdf-owner-password">Owner password (optional)</label><input id="pdf-owner-password" type="password" autoComplete="new-password" value={ownerPassword} onChange={(event) => setOwnerPassword(event.target.value)} /><small>Defaults to the open password. Use a separate owner password if you want different permissions controls.</small></div>
            <div className="field"><span className="field-label">Reader permissions</span><label className="checkbox-row"><input type="checkbox" checked={permissions.printing} onChange={(event) => setPermissions({ ...permissions, printing: event.target.checked })} /> Allow printing</label><label className="checkbox-row"><input type="checkbox" checked={permissions.modifying} onChange={(event) => setPermissions({ ...permissions, modifying: event.target.checked })} /> Allow modifying</label><label className="checkbox-row"><input type="checkbox" checked={permissions.copying} onChange={(event) => setPermissions({ ...permissions, copying: event.target.checked })} /> Allow copying</label><label className="checkbox-row"><input type="checkbox" checked={permissions.annotating} onChange={(event) => setPermissions({ ...permissions, annotating: event.target.checked })} /> Allow annotations</label><label className="checkbox-row"><input type="checkbox" checked={permissions.forms} onChange={(event) => setPermissions({ ...permissions, forms: event.target.checked })} /> Allow form filling</label><small>Permissions are advisory and depend on the PDF reader. A user password is required for confidentiality.</small></div>
          </div> : <div style={{ marginTop: 16 }}>
            <div className="field"><label htmlFor="pdf-signer-name">Signer name</label><input id="pdf-signer-name" value={signerName} onChange={(event) => setSignerName(event.target.value)} placeholder="Name to display" /></div>
            <div className="form-row"><div className="field"><label htmlFor="pdf-sign-page">Page number</label><input id="pdf-sign-page" type="number" min="1" value={pageNumber} onChange={(event) => setPageNumber(event.target.value)} /></div><div className="field"><label htmlFor="pdf-signature-image">Signature image (optional)</label><input id="pdf-signature-image" type="file" accept="image/*" onChange={(event) => setSignatureImage(event.target.files?.[0] ?? null)} /></div></div>
            <div className="notice notice-warning"><strong>Visible stamp only</strong><p className="small">For a cryptographic digital signature, use a certificate-based signing workflow and verify it in a compatible reader.</p></div>
          </div>}
          {error ? <div className="notice notice-error" role="alert">{error}</div> : null}{notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
          <div className="form-actions"><button className="button button-primary" type="button" onClick={process} disabled={!file || busy}>{busy ? 'Processing…' : mode === 'protect' ? 'Protect PDF' : 'Add visible signature'}</button><button className="button button-secondary" type="button" onClick={save} disabled={!result}>Download PDF</button></div>
        </section>
        <section className="card"><h2>Output &amp; safety</h2>{result ? <div className="notice notice-success"><strong>Ready to download</strong><p className="small">{formatBytes(result.size)} · application/pdf</p></div> : <p className="small muted">Your processed PDF will appear here.</p>}<div className="divider" /><p className="small muted">{mode === 'protect' ? 'AES-256 encryption is applied locally. Test the protected file with the password before sharing it. PDF permission flags are not a confidentiality boundary by themselves.' : 'Review the signature placement and signer name before downloading. A visible stamp does not prove identity or provide a certificate-backed signature.'}</p></section>
      </div>
    </div>
  );
}
