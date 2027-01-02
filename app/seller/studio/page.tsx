import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SellerStudio } from '@/components/seller-studio';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Seller Studio — Listing Packs & Mockups' };

export default function SellerStudioPage() {
  return <ToolShell icon="seller" eyebrow="SELLER STUDIO / PHASE 2" title="Seller Studio" description="Create exact-size listing packs and user-owned mockup scenes locally, without unlicensed stock media or AI listing copy."><Suspense fallback={<div className="notice">Loading Seller Studio…</div>}><SellerStudio /></Suspense></ToolShell>;
}
