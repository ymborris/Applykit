import type { Profile } from '@/lib/profile';

export type CvSection = {
  id: 'summary' | 'experience' | 'skills' | 'education';
  title: 'PROFILE' | 'EXPERIENCE' | 'SKILLS' | 'EDUCATION';
  text: string;
};

export type CvDocumentData = {
  name: string;
  headline: string;
  secondaryProfession: string;
  contact: string;
  sections: CvSection[];
};

/** A realistic example makes the template picker useful before the first edit. */
export const cvSampleProfile: Profile = {
  fullName: 'Alex Morgan',
  email: 'alex@example.com',
  phone: '+237 600 000 000',
  location: 'Douala, Cameroon',
  profession: 'Product designer',
  headline: 'Designing clear, useful digital experiences',
  summary: 'Product designer with a focus on thoughtful research, accessible interfaces, and practical collaboration.',
  experience: 'Senior Product Designer · Northstar Studio · 2022–Present\nLed end-to-end design for web and mobile products, from discovery through launch.',
  skills: 'User research · Interaction design · Prototyping · Design systems',
  education: 'BA, Design · University of Example · 2020',
  jobTitle: '',
  company: '',
  coverLetter: '',
};

export function profileHasContent(profile: Profile): boolean {
  return Object.values(profile).some((value) => value.trim().length > 0);
}

/** Shared by the HTML preview and PDF export so both use identical content. */
export function getCvDocumentData(profile: Profile): CvDocumentData {
  const contact = [profile.email, profile.phone, profile.location].filter(Boolean).join(' · ');
  const secondaryProfession = profile.profession && profile.profession !== profile.headline ? profile.profession : '';
  const sections = ([
    { id: 'summary', title: 'PROFILE', text: profile.summary },
    { id: 'experience', title: 'EXPERIENCE', text: profile.experience },
    { id: 'skills', title: 'SKILLS', text: profile.skills },
    { id: 'education', title: 'EDUCATION', text: profile.education },
  ] satisfies CvSection[]).filter((section) => section.text.trim().length > 0);
  return {
    name: profile.fullName || 'Your name',
    headline: profile.headline || profile.profession || '',
    secondaryProfession,
    contact,
    sections,
  };
}
