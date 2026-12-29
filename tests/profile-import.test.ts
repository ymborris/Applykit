import { describe, expect, it } from 'vitest';
import { importedFieldsAfterEdit, type Profile } from '@/lib/profile';

describe('imported profile text privacy', () => {
  it('keeps imported text excluded after ordinary edits', () => {
    const imported = new Set<keyof Profile>(['summary']);
    const next = importedFieldsAfterEdit(imported, 'summary', 'Edited but possibly still imported text');
    expect(next.has('summary')).toBe(true);
    expect(imported.has('summary')).toBe(true);
  });

  it('allows new manual text only after the field is cleared and re-entered', () => {
    const imported = new Set<keyof Profile>(['summary']);
    const cleared = importedFieldsAfterEdit(imported, 'summary', '');
    expect(cleared.has('summary')).toBe(false);
    const manual = importedFieldsAfterEdit(cleared, 'summary', 'New manually written summary');
    expect(manual.has('summary')).toBe(false);
  });

  it('marks a reviewed AI suggestion as new text', () => {
    const imported = new Set<keyof Profile>(['experience']);
    const next = importedFieldsAfterEdit(imported, 'experience', 'Reviewed suggestion', true);
    expect(next.has('experience')).toBe(false);
  });
});
