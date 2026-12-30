export type CvTemplateLayout = 'classic' | 'sidebar' | 'bold' | 'clean' | 'compact' | 'executive' | 'editorial' | 'minimal';
export type CvTemplateAccent = 'violet' | 'blue' | 'green' | 'navy' | 'orange' | 'gray';

export type CvTemplateDefinition = {
  id: string;
  name: string;
  description: string;
  layout: CvTemplateLayout;
  accent: CvTemplateAccent;
  /** PDF geometry is shared by the picker and the exported document. */
  margin: number;
  nameSize: number;
  sectionSize: number;
  headlineSize: number;
};

/**
 * Original ApplyKit layouts, informed by common clean one- and two-column CV
 * patterns. Regional names describe visual conventions, not official rules.
 * Keep the original IDs so profiles saved by earlier versions remain usable.
 */
export const modernCvTemplates = [
  {
    id: 'european-cv', name: 'European CV',
    description: 'A calm single-column layout with clear section rules.',
    layout: 'classic', accent: 'blue', margin: 56, nameSize: 27, sectionSize: 11, headlineSize: 13,
  },
  {
    id: 'canadian-cv', name: 'Canadian CV',
    description: 'A structured sidebar for skills, education, and contact details.',
    layout: 'sidebar', accent: 'green', margin: 48, nameSize: 25, sectionSize: 11, headlineSize: 13,
  },
  {
    id: 'american-cv', name: 'American CV',
    description: 'A confident headline and bold, easy-to-scan sections.',
    layout: 'bold', accent: 'navy', margin: 52, nameSize: 31, sectionSize: 12, headlineSize: 15,
  },
  {
    id: 'modern', name: 'Modern CV',
    description: 'Clean spacing with a strong violet accent.',
    layout: 'clean', accent: 'violet', margin: 58, nameSize: 28, sectionSize: 11, headlineSize: 14,
  },
  {
    id: 'modern-sidebar', name: 'Modern Sidebar',
    description: 'A dedicated sidebar for a structured look.',
    layout: 'sidebar', accent: 'violet', margin: 48, nameSize: 25, sectionSize: 11, headlineSize: 13,
  },
  {
    id: 'modern-bold', name: 'Modern Bold',
    description: 'A larger heading and confident section rules.',
    layout: 'bold', accent: 'violet', margin: 52, nameSize: 31, sectionSize: 12, headlineSize: 15,
  },
  {
    id: 'modern-clean', name: 'Modern Clean',
    description: 'Generous margins and quiet typography.',
    layout: 'minimal', accent: 'gray', margin: 66, nameSize: 25, sectionSize: 10, headlineSize: 13,
  },
  {
    id: 'executive-cv', name: 'Executive CV',
    description: 'A traditional serif-style hierarchy for leadership roles.',
    layout: 'executive', accent: 'navy', margin: 62, nameSize: 27, sectionSize: 11, headlineSize: 13,
  },
  {
    id: 'classic-serif', name: 'Classic Serif',
    description: 'Timeless spacing and understated section headings.',
    layout: 'classic', accent: 'gray', margin: 60, nameSize: 26, sectionSize: 10, headlineSize: 13,
  },
  {
    id: 'compact-grid', name: 'Compact Grid',
    description: 'A compact sidebar layout for dense experience sections.',
    layout: 'sidebar', accent: 'blue', margin: 42, nameSize: 23, sectionSize: 10, headlineSize: 12,
  },
  {
    id: 'editorial-cv', name: 'Editorial CV',
    description: 'Strong rules and editorial pacing without decorative clutter.',
    layout: 'editorial', accent: 'orange', margin: 54, nameSize: 30, sectionSize: 11, headlineSize: 14,
  },
  {
    id: 'minimal-cv', name: 'Minimal CV',
    description: 'Quiet typography, generous whitespace, and minimal rules.',
    layout: 'minimal', accent: 'gray', margin: 70, nameSize: 24, sectionSize: 10, headlineSize: 12,
  },
] as const satisfies readonly CvTemplateDefinition[];

export type ModernCvTemplate = typeof modernCvTemplates[number]['id'];
/** Legacy values remain readable for profiles saved by earlier versions. */
export type CvTemplate = ModernCvTemplate | 'classic' | 'compact';

const legacyTemplates: Record<'classic' | 'compact', CvTemplateDefinition> = {
  classic: {
    id: 'classic', name: 'Classic (legacy)', description: 'The original single-column layout.',
    layout: 'classic', accent: 'gray', margin: 52, nameSize: 25, sectionSize: 10, headlineSize: 13,
  },
  compact: {
    id: 'compact', name: 'Compact (legacy)', description: 'The original compact layout.',
    layout: 'compact', accent: 'gray', margin: 42, nameSize: 22, sectionSize: 10, headlineSize: 13,
  },
};

export function getCvTemplateDefinition(template: CvTemplate): CvTemplateDefinition {
  return modernCvTemplates.find((item) => item.id === template) ?? legacyTemplates[template as 'classic' | 'compact'] ?? legacyTemplates.classic;
}

export function isCvTemplate(value: unknown): value is CvTemplate {
  return typeof value === 'string' && (
    modernCvTemplates.some((template) => template.id === value)
    || value === 'classic' || value === 'compact'
  );
}

export function isModernCvTemplate(value: string): value is ModernCvTemplate {
  return modernCvTemplates.some((template) => template.id === value);
}
