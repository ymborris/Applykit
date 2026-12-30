export type CvTemplateLayout =
  | 'europass'
  | 'competency'
  | 'ats'
  | 'statement'
  | 'timeline'
  | 'sidebar'
  | 'bold'
  | 'clean'
  | 'executive'
  | 'classic'
  | 'compact'
  | 'minimal';
export type CvTemplateAccent = 'violet' | 'blue' | 'green' | 'navy' | 'orange' | 'gray';
export type CvTemplateFont = 'sans' | 'serif';
export type CvTemplateRegion = 'canada' | 'us' | 'uk' | 'eu' | 'international';
export type CvTemplatePaper = 'a4' | 'letter';

export type CvTemplateDefinition = {
  id: string;
  name: string;
  description: string;
  /** Regional convention the design follows; visual conventions, not official rules. */
  region: CvTemplateRegion;
  layout: CvTemplateLayout;
  accent: CvTemplateAccent;
  font: CvTemplateFont;
  paper: CvTemplatePaper;
  /** PDF geometry is shared by the picker and the exported document. */
  margin: number;
  nameSize: number;
  sectionSize: number;
  headlineSize: number;
};

/**
 * Twelve original ApplyKit designs. Regional research notes live in
 * docs/BUILD_SPEC.md (CV templates section): Canada — resume not CV, Letter
 * paper, Core Competencies skills grid, concise, no photo; US — ATS-clean
 * single column, standard headings, no photo and no objective; UK — two A4
 * pages opening with a personal statement, no photo; EU/Europass-style —
 * structured personal-information and section tables, dated entries. Layouts
 * are intentionally one-per-template so previews render genuinely distinct
 * documents. Keep the original IDs so profiles saved by earlier versions
 * remain usable.
 */
export const modernCvTemplates = [
  {
    id: 'european-cv', name: 'Europass-style CV (EU)',
    description: 'Structured personal-information and section tables with dated entries, following Europass conventions.',
    region: 'eu', layout: 'europass', accent: 'blue', font: 'sans', paper: 'a4',
    margin: 50, nameSize: 24, sectionSize: 11, headlineSize: 12,
  },
  {
    id: 'canadian-cv', name: 'Canadian resume',
    description: 'Core Competencies skills grid up top, concise single column, no photo — Canadian recruiter conventions.',
    region: 'canada', layout: 'competency', accent: 'green', font: 'sans', paper: 'letter',
    margin: 54, nameSize: 24, sectionSize: 11, headlineSize: 12,
  },
  {
    id: 'american-cv', name: 'US ATS resume',
    description: 'ATS-clean single column with standard headings, plain typography, no photo and no objective.',
    region: 'us', layout: 'ats', accent: 'navy', font: 'sans', paper: 'letter',
    margin: 54, nameSize: 22, sectionSize: 11, headlineSize: 12,
  },
  {
    id: 'editorial-cv', name: 'UK CV — personal statement',
    description: 'Opens with a personal statement, serif headings, generous two-page A4 pacing — UK conventions.',
    region: 'uk', layout: 'statement', accent: 'navy', font: 'serif', paper: 'a4',
    margin: 62, nameSize: 26, sectionSize: 11, headlineSize: 12,
  },
  {
    id: 'modern', name: 'Modern timeline',
    description: 'Accent-barred sections with a strong name block and structured pacing.',
    region: 'international', layout: 'timeline', accent: 'violet', font: 'sans', paper: 'a4',
    margin: 56, nameSize: 28, sectionSize: 11, headlineSize: 14,
  },
  {
    id: 'modern-sidebar', name: 'Modern Sidebar',
    description: 'A dedicated tinted sidebar for contact, skills, and education.',
    region: 'international', layout: 'sidebar', accent: 'violet', font: 'sans', paper: 'a4',
    margin: 48, nameSize: 25, sectionSize: 11, headlineSize: 13,
  },
  {
    id: 'modern-bold', name: 'Modern Bold',
    description: 'Oversized display name and confident uppercase section rules.',
    region: 'international', layout: 'bold', accent: 'violet', font: 'sans', paper: 'a4',
    margin: 52, nameSize: 31, sectionSize: 12, headlineSize: 15,
  },
  {
    id: 'modern-clean', name: 'Modern Clean',
    description: 'Centered header, generous margins, and quiet hairline dividers.',
    region: 'international', layout: 'clean', accent: 'violet', font: 'sans', paper: 'a4',
    margin: 58, nameSize: 27, sectionSize: 11, headlineSize: 13,
  },
  {
    id: 'executive-cv', name: 'Executive CV',
    description: 'Serif leadership hierarchy with a double rule and reserved spacing.',
    region: 'international', layout: 'executive', accent: 'navy', font: 'serif', paper: 'a4',
    margin: 62, nameSize: 27, sectionSize: 11, headlineSize: 13,
  },
  {
    id: 'classic-serif', name: 'Classic Serif',
    description: 'Centered serif name with timeless spacing and understated headings.',
    region: 'international', layout: 'classic', accent: 'gray', font: 'serif', paper: 'a4',
    margin: 60, nameSize: 26, sectionSize: 10, headlineSize: 13,
  },
  {
    id: 'compact-grid', name: 'Compact Grid',
    description: 'A dense two-column body grid for long experience sections.',
    region: 'international', layout: 'compact', accent: 'blue', font: 'sans', paper: 'a4',
    margin: 42, nameSize: 23, sectionSize: 10, headlineSize: 12,
  },
  {
    id: 'minimal-cv', name: 'Minimal CV',
    description: 'Quiet typography, generous whitespace, and minimal rules.',
    region: 'international', layout: 'minimal', accent: 'gray', font: 'sans', paper: 'a4',
    margin: 70, nameSize: 24, sectionSize: 10, headlineSize: 12,
  },
] as const satisfies readonly CvTemplateDefinition[];

export type ModernCvTemplate = typeof modernCvTemplates[number]['id'];
/** Legacy values remain readable for profiles saved by earlier versions. */
export type CvTemplate = ModernCvTemplate | 'classic' | 'compact';

const legacyTemplates: Record<'classic' | 'compact', CvTemplateDefinition> = {
  classic: {
    id: 'classic', name: 'Classic (legacy)', description: 'The original single-column layout.',
    region: 'international', layout: 'classic', accent: 'gray', font: 'serif', paper: 'a4',
    margin: 52, nameSize: 25, sectionSize: 10, headlineSize: 13,
  },
  compact: {
    id: 'compact', name: 'Compact (legacy)', description: 'The original compact layout.',
    region: 'international', layout: 'compact', accent: 'gray', font: 'sans', paper: 'a4',
    margin: 42, nameSize: 22, sectionSize: 10, headlineSize: 13,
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
