import type { Metadata } from 'next';
import { SellerStudio } from '@/components/seller-studio';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Seller Studio — Listing Packs & Mockups' };

export default function SellerStudioPage() {
  return <ToolShell eyebrow="SELLER STUDIO / PHASE 2" title="Seller Studio" description="Create exact-size listing packs and user-owned mockup scenes locally, without unlicensed stock media or AI listing copy."><SellerStudio /></ToolShell>;
}
