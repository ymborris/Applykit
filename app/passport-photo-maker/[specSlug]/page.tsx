import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ToolShell } from '@/components/tool-shell';
import { launchEnabledPhotoSpecs, PHOTO_DISCLAIMER } from '@/lib/photo-specs';

type PageProps = { params: Promise<{ specSlug: string }> };

function specFor(slug: string) {
  return launchEnabledPhotoSpecs.find((spec) => spec.slug === slug);
}

export function generateStaticParams() {
  return launchEnabledPhotoSpecs.map((spec) => ({ specSlug: spec.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { specSlug } = await params;
  const spec = specFor(specSlug);
  return { title: spec ? `${spec.categoryLabel} Photo Requirements` : 'Photo Requirements Not Available' };
}

export default async function PhotoSpecPage({ params }: PageProps) {
  const { specSlug } = await params;
  const spec = specFor(specSlug);
  if (!spec) notFound();
  return <ToolShell eyebrow="OFFICIAL PHOTO REQUIREMENTS" title={spec.categoryLabel} description={`${spec.countryCode} · ${spec.documentChannel.replaceAll('_', ' ')}`}><article className="card"><div className="notice notice-primary"><strong>Verified launch record</strong><p className="small">Source checked {spec.lastVerifiedDate}. Only this verified, launch-enabled catalog entry can enable a preset.</p></div><div className="divider" /><p><a href={spec.officialSourceUrl} target="_blank" rel="noreferrer">Read the official source</a></p><p className="small muted">ApplyKit helps with sizing and formatting. Review the complete official instructions and the selected document channel before uploading or exporting.</p><div className="notice notice-warning">{PHOTO_DISCLAIMER}</div><div className="form-actions"><Link className="button button-primary" href={`/passport-photo-maker?spec=${spec.slug}`}>Open Passport Photo Maker</Link></div></article></ToolShell>;
}
