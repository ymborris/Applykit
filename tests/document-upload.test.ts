import { describe, expect, it } from 'vitest';
import { extractProfileCandidates } from '@/lib/document-upload';

describe('local document field review', () => {
  it('maps labeled identity, profession, education, experience, and skills for review', () => {
    const candidates = extractProfileCandidates([
      'Full name: Ada Lovelace',
      'Email: ada@example.com',
      'Phone: +234 800 000 0000',
      'Location: Douala, CM',
      'Profession: Accountant',
      'Education:',
      'BSc Accounting, Example University',
      '2020–2024',
      'Experience:',
      'Accountant · Example Company · 2024–2026',
      'Skills: Excel, reporting, reconciliation',
    ].join('\n'));
    expect(candidates).toMatchObject({
      fullName: 'Ada Lovelace',
      email: 'ada@example.com',
      phone: '+234 800 000 0000',
      location: 'Douala, CM',
      profession: 'Accountant',
      education: 'BSc Accounting, Example University\n2020–2024',
      experience: 'Accountant · Example Company · 2024–2026',
      skills: 'Excel, reporting, reconciliation',
    });
  });

  it('does not guess unlabeled degrees, dates, or identity details', () => {
    const candidates = extractProfileCandidates('BSc Accounting\n2020–2024\nAda Lovelace');
    expect(candidates.education).toBeUndefined();
    expect(candidates.fullName).toBeUndefined();
    expect(candidates.profession).toBeUndefined();
  });
});
