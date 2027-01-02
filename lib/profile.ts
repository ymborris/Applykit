export type Profile = {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  profession: string;
  headline: string;
  summary: string;
  experience: string;
  skills: string;
  education: string;
  jobTitle: string;
  company: string;
  coverLetter: string;
};

export const emptyProfile: Profile = {
  fullName: '',
  email: '',
  phone: '',
  location: '',
  profession: '',
  headline: '',
  summary: '',
  experience: '',
  skills: '',
  education: '',
  jobTitle: '',
  company: '',
  coverLetter: '',
};

/**
 * Keep directly imported text marked until the user clears and re-enters it,
 * or explicitly applies a reviewed AI suggestion. Ordinary edits can still
 * contain uploaded content and therefore remain excluded from AI context.
 */
export function importedFieldsAfterEdit(
  current: ReadonlySet<keyof Profile>,
  field: keyof Profile,
  value: string,
  reviewedAi = false,
): Set<keyof Profile> {
  const next = new Set(current);
  if (!next.has(field) || (!reviewedAi && value.trim())) return next;
  next.delete(field);
  return next;
}

export function profileToText(profile: Profile, mode: 'cv' | 'cover-letter'): string {
  const contact = [profile.email, profile.phone, profile.location].filter(Boolean).join(' · ');
  if (mode === 'cover-letter') {
    return [
      profile.fullName || 'Your name',
      contact,
      '',
      profile.jobTitle ? `Re: ${profile.jobTitle}${profile.company ? ` at ${profile.company}` : ''}` : '',
      '',
      profile.coverLetter || profile.summary || 'Write your cover letter here.',
    ].filter((line, index) => line || index < 4).join('\n');
  }
  const secondaryProfession = profile.profession && profile.profession !== profile.headline ? profile.profession : '';
  return [
    profile.fullName || 'Your name',
    profile.headline || profile.profession,
    secondaryProfession,
    contact,
    '',
    profile.summary && `PROFILE\n${profile.summary}`,
    profile.experience && `EXPERIENCE\n${profile.experience}`,
    profile.skills && `SKILLS\n${profile.skills}`,
    profile.education && `EDUCATION\n${profile.education}`,
  ].filter(Boolean).join('\n\n');
}
