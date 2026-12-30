import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PhotoSpecDetails } from '@/components/photo-spec-details';
import { ToolShell } from '@/components/tool-shell';
import {
  launchEnabledPhotoSpecs,
  photoSpecCropEnabled,
  PHOTO_DISCLAIMER,
} from '@/lib/photo-specs';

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
  return {
    title: spec ? `${spec.categoryLabel} Photo Requirements` : 'Photo Requirements Not Available',
    description: spec ? `Verified official-source requirements for ${spec.categoryLabel}.` : undefined,
  };
}

export default async function PhotoSpecPage({ params }: PageProps) {
  const { specSlug } = await params;
  const spec = specFor(specSlug);
  if (!spec) notFound();
  const editable = photoSpecCropEnabled(spec);
  return <ToolShell icon="passport" eyebrow="OFFICIAL PHOTO REQUIREMENTS" title={spec.categoryLabel} description={`${spec.countryCode} · ${spec.documentChannel.replaceAll('_', ' ')}`}>
    <article className="card photo-spec-page">
      <div className="notice notice-primary"><strong>{spec.verificationStatus === 'conflict' ? 'Official-source record · conflict noted' : 'Verified official-source record'}</strong><p className="small">Source checked {spec.lastVerifiedDate}. {editable ? 'This verified record enables only the listed local operations.' : 'This reference page does not enable crop or export.'}</p></div>
      <div className="divider" />
      <PhotoSpecDetails spec={spec} />
      <p><a href={spec.officialSourceUrl} target="_blank" rel="noreferrer">Read the primary official source</a></p>
      <div className="notice notice-warning">{PHOTO_DISCLAIMER}</div>
      <div className="form-actions"><Link className="button button-primary" href={`/passport-photo-maker?spec=${spec.slug}`}>{editable ? 'Open the local crop and sizing tool' : 'Open requirements and local upload'}</Link></div>
    </article>
  </ToolShell>;
}
