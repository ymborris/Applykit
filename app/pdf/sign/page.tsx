import type { Metadata } from 'next';
import { PdfSecurityTool } from '@/components/pdf-security-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Sign PDF — Visible Signature' };

export default function PdfSignPage() {
  return <ToolShell icon="sign" eyebrow="PDF SUITE / PHASE 3" title="Sign PDF" description="Add a visible signature stamp locally, with a clear distinction from cryptographic digital signing."><PdfSecurityTool mode="sign" /></ToolShell>;
}
