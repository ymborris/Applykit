import { describe, expect, it } from 'vitest';
import { cvSampleProfile, getCvDocumentData, profileHasContent } from '@/lib/cv-document';
import { emptyProfile } from '@/lib/profile';

describe('shared CV document content', () => {
  it('uses the same structured sections for every layout', () => {
    const data = getCvDocumentData(cvSampleProfile);
    expect(data.name).toBe('Alex Morgan');
    expect(data.sections.map((section) => section.id)).toEqual(['summary', 'experience', 'skills', 'education']);
    expect(data.contact).toContain('alex@example.com');
  });

  it('distinguishes an empty editor from a content-driven profile', () => {
    expect(profileHasContent(emptyProfile)).toBe(false);
    expect(getCvDocumentData({ ...emptyProfile, fullName: 'Ada Lovelace' }).name).toBe('Ada Lovelace');
    expect(getCvDocumentData(emptyProfile).sections).toEqual([]);
  });
});
