import type { Metadata } from 'next';
import { PdfSecurityTool } from '@/components/pdf-security-tool';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Protect PDF with Password' };

export default function PdfProtectPage() {
  return <ToolShell icon="protect" eyebrow="PDF SUITE / PHASE 3" title="Protect PDF" description="Apply browser-local AES-256 password protection and explicit reader permissions."><PdfSecurityTool mode="protect" /></ToolShell>;
}
