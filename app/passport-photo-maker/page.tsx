import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PassportMaker } from '@/components/passport-maker';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Passport Photo Maker' };

export default function PassportPhotoMakerPage() {
  return <ToolShell icon="passport" eyebrow="PASSPORT PHOTO MAKER" title="Worldwide photo requirements, without guessing" description="Select a country and category, upload locally, and use only verified official specifications for cropping and export."><Suspense fallback={<div className="notice">Loading the photo catalog…</div>}><PassportMaker /></Suspense></ToolShell>;
}
