export const modernCvTemplates = [
  {
    id: 'modern',
    name: 'Modern Studio',
    description: 'Clean spacing with a strong violet accent.',
    layout: 'classic',
  },
  {
    id: 'modern-sidebar',
    name: 'Modern Sidebar',
    description: 'A dedicated sidebar for a structured look.',
    layout: 'sidebar',
  },
  {
    id: 'modern-bold',
    name: 'Modern Bold',
    description: 'A larger heading and confident section rules.',
    layout: 'bold',
  },
  {
    id: 'modern-clean',
    name: 'Modern Clean',
    description: 'Generous margins and quiet typography.',
    layout: 'clean',
  },
] as const;

export type ModernCvTemplate = typeof modernCvTemplates[number]['id'];
/** Legacy values remain readable for profiles saved by earlier versions. */
export type CvTemplate = ModernCvTemplate | 'classic' | 'compact';

export function isCvTemplate(value: unknown): value is CvTemplate {
  return typeof value === 'string' && (
    modernCvTemplates.some((template) => template.id === value)
    || value === 'classic' || value === 'compact'
  );
}

export function isModernCvTemplate(value: string): value is ModernCvTemplate {
  return modernCvTemplates.some((template) => template.id === value);
}
