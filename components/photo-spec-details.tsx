import {
  photoSpecCropEnabled,
  type LaunchEnabledPhotoSpec,
  type PhotoRangeRule,
} from '@/lib/photo-specs';

function dimensions(spec: LaunchEnabledPhotoSpec): string | undefined {
  const parts: string[] = [];
  if (spec.digitalExactWidthPx && spec.digitalExactHeightPx) {
    parts.push(`Official tool output: exactly ${spec.digitalExactWidthPx} × ${spec.digitalExactHeightPx} px`);
  }
  if (spec.digitalMinWidthPx && spec.digitalMinHeightPx) {
    parts.push(`At least ${spec.digitalMinWidthPx} × ${spec.digitalMinHeightPx} px`);
  }
  if (spec.digitalMaxWidthPx && spec.digitalMaxHeightPx) {
    parts.push(`No more than ${spec.digitalMaxWidthPx} × ${spec.digitalMaxHeightPx} px`);
  }
  return parts.join('; ') || undefined;
}

function printDimensions(spec: LaunchEnabledPhotoSpec): string | undefined {
  if (!spec.printWidthMm || !spec.printHeightMm) return undefined;
  const minimum = spec.printWidthMmMinimum || spec.printHeightMmMinimum ? 'At least ' : '';
  const inches = spec.printWidthIn && spec.printHeightIn ? ` (${spec.printWidthIn} × ${spec.printHeightIn} in)` : '';
  return `${minimum}${spec.printWidthMm} × ${spec.printHeightMm} mm${inches}`;
}

function range(rule: PhotoRangeRule | undefined, unit: string): string | undefined {
  return rule ? `${rule.min}–${rule.max}${unit} · ${rule.definition}` : undefined;
}

function fileSize(spec: LaunchEnabledPhotoSpec): string | undefined {
  if (spec.minFileSize === undefined && spec.maxFileSize === undefined) return undefined;
  const minimum = spec.minFileSize === undefined ? undefined : `At least ${spec.minFileSize} ${spec.fileSizeUnit ?? 'source unit'}`;
  const maximum = spec.maxFileSize === undefined ? undefined : `No more than ${spec.maxFileSize} ${spec.maxFileSizeUnit ?? spec.fileSizeUnit ?? 'source unit'}`;
  return [minimum, maximum].filter(Boolean).join('; ') || undefined;
}

function professionalRule(value: boolean | 'unknown' | undefined): string | undefined {
  if (value === true) return 'Commercial photographer required';
  if (value === false) return 'A professional photographer is not required by the checked source';
  return value === 'unknown' ? 'Not established by the checked source' : undefined;
}

function originalRule(value: boolean | 'unknown' | undefined): string | undefined {
  if (value === true) return 'Original and unaltered photo required';
  if (value === false) return 'No original/unaltered requirement recorded for this channel';
  return value === 'unknown' ? 'Alteration rules are channel-specific; only the explicitly enabled operations are allowed' : undefined;
}

function diyRule(value: boolean | 'unknown' | undefined): string | undefined {
  if (value === true) return 'Self-taken photo allowed; this does not permit every edit';
  if (value === false) return 'Self-taken photo not accepted for this channel';
  return value === 'unknown' ? 'Not established by the checked source' : undefined;
}

function backgroundRule(value: boolean | 'unknown' | undefined): string | undefined {
  if (value === true) return 'Background replacement permitted by the checked source';
  if (value === false) return 'Background replacement/alteration not accepted';
  return value === 'unknown' ? 'Not established; background replacement remains disabled' : undefined;
}

export function PhotoSpecDetails({ spec }: { spec: LaunchEnabledPhotoSpec }) {
  const editable = photoSpecCropEnabled(spec);
  const rows: Array<[string, string | undefined]> = [
    ['Application channel', spec.documentChannel.replaceAll('_', ' ')],
    ['Digital dimensions', dimensions(spec)],
    ['Print dimensions', printDimensions(spec)],
    ['Aspect / orientation', [spec.aspectRatio, spec.orientation].filter(Boolean).join(' · ') || undefined],
    ['Accepted formats', spec.allowedFormats?.join(', ')],
    ['File size', fileSize(spec)],
    ['Compression', spec.maxCompressionRatio ? `Ratio should be ${spec.maxCompressionRatio}:1 or less; not verifiable from dimensions and bytes alone` : undefined],
    ['Scanned photo', spec.scanDpi ? `${spec.scanDpiMinimum ? 'At least ' : ''}${spec.scanDpi} ppi` : undefined],
    ['Colour', spec.digitalColour],
    ['Head size', range(spec.headSizePercent, '% of image height') ?? range(spec.headSizeMillimetres, ' mm')],
    ['Eye line', range(spec.eyeLinePercentFromBottom, '% from bottom')],
    ['Background', spec.backgroundColour],
    ['Recency', spec.recencyLimit],
    ['Copies', spec.copiesRequired],
    ['Print paper', spec.printPaperRules],
    ['Photographer', professionalRule(spec.professionalPhotographerRequired)],
    ['Original / alteration', originalRule(spec.originalUnalteredRequired)],
    ['DIY photo', diyRule(spec.diyPhotoPermitted)],
    ['Glasses', spec.glassesRules],
    ['Head covering', spec.headCoveringRules],
    ['Background replacement', backgroundRule(spec.backgroundReplacementPermitted)],
    ['ApplyKit operations', editable ? spec.allowedOperations.join(', ') : 'Browser crop tool (free) · paid passport pack not enabled'],
  ];

  return <div className="photo-spec-details">
    <div className={`notice ${editable ? 'notice-success' : 'notice-primary'}`}>
      <strong>{editable ? 'Verified editable preset' : spec.verificationStatus === 'conflict' ? 'Official requirements · source conflict noted' : 'Verified requirements page'}</strong>
      <p className="small">{editable ? 'Only the listed crop/resize operations are enabled for the paid passport pack. Numeric checks do not guarantee official acceptance.' : 'The free browser crop tool is available for this record with its published target frame. Where official rules sit in tension with cropping, they appear as information notes with the result — the paid passport pack remains restricted to verified editable records.'}</p>
    </div>
    {spec.sourceTitle ? <p className="small"><strong>Source:</strong> {spec.sourceTitle}</p> : null}
    <dl className="photo-spec-list">
      {rows.filter((row): row is [string, string] => Boolean(row[1])).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {spec.fileSizeConvention ? <p className="small muted">{spec.fileSizeConvention}</p> : null}
    {spec.channelNote ? <div className="notice notice-warning"><strong>Channel and operation note</strong><p className="small">{spec.channelNote}</p></div> : null}
    {spec.sourceNotes ? <p className="small muted">{spec.sourceNotes}</p> : null}
    {(spec.conflicts ?? []).map((conflict) => <div className="notice notice-error" key={conflict}><strong>Unresolved source conflict</strong><p className="small">{conflict}</p></div>)}
    {(spec.excludedConflicts ?? []).map((conflict) => <p className="small muted" key={conflict}><strong>Excluded from this scoped record:</strong> {conflict}</p>)}
    {spec.additionalSourceUrls?.length ? <p className="small">Additional official sources: {spec.additionalSourceUrls.map((url, index) => <span key={url}> <a href={url} target="_blank" rel="noreferrer">Source {index + 2}</a></span>)}</p> : null}
    <p className="small muted">Source checked {spec.lastVerifiedDate}{spec.sourceModifiedDate ? ` · source modified ${spec.sourceModifiedDate}` : ''}{spec.sourcePublishedDate ? ` · published ${spec.sourcePublishedDate}` : ''}.</p>
  </div>;
}
