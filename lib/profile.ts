export type Profile = {
  fullName: string;
  email: string;
  phone: string;
  location: string;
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
  headline: '',
  summary: '',
  experience: '',
  skills: '',
  education: '',
  jobTitle: '',
  company: '',
  coverLetter: '',
};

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
  return [
    profile.fullName || 'Your name',
    profile.headline,
    contact,
    '',
    profile.summary && `PROFILE\n${profile.summary}`,
    profile.experience && `EXPERIENCE\n${profile.experience}`,
    profile.skills && `SKILLS\n${profile.skills}`,
    profile.education && `EDUCATION\n${profile.education}`,
  ].filter(Boolean).join('\n\n');
}
