import type { IconName } from '@/components/icons';

export type FreeTool = {
  href: string;
  label: string;
  description: string;
  icon: IconName;
};

export type FreeToolGroup = {
  id: string;
  title: string;
  icon: IconName;
  description: string;
  tools: readonly FreeTool[];
};

/**
 * One public catalog for the homepage, /tools, and account dashboard. These are
 * browser-local/free entry points, not a second paid-output pricing matrix.
 */
export const FREE_TOOL_GROUPS: readonly FreeToolGroup[] = [
  {
    id: 'pdf-tools',
    title: 'PDF Tools',
    icon: 'pdf',
    description: 'Merge, split, convert, organise, secure, and proofread PDFs in your browser.',
    tools: [
      { href: '/pdf/merge', label: 'Merge PDF', description: 'Combine PDF files in the order you choose.', icon: 'merge' },
      { href: '/pdf/split', label: 'Split PDF', description: 'Extract selected pages into a new PDF.', icon: 'split' },
      { href: '/pdf/compress', label: 'Compress PDF', description: 'Rewrite a PDF with a smaller file size.', icon: 'compress' },
      { href: '/pdf/rotate', label: 'Rotate PDF', description: 'Rotate selected pages without rasterizing them.', icon: 'rotate' },
      { href: '/pdf/organize', label: 'Organise PDF', description: 'Reorder, remove, rotate, and insert PDF pages.', icon: 'organize' },
      { href: '/pdf/watermark', label: 'PDF Watermark', description: 'Add a configurable visible watermark.', icon: 'watermark' },
      { href: '/pdf/page-numbers', label: 'PDF Page Numbers', description: 'Add page numbers to a PDF.', icon: 'pageNumbers' },
      { href: '/pdf/redact', label: 'Redact PDF', description: 'Permanently cover selected areas in a flattened PDF.', icon: 'redact' },
      { href: '/pdf/protect', label: 'Protect PDF', description: 'Add AES-256 password protection and permissions.', icon: 'protect' },
      { href: '/pdf/sign', label: 'Sign PDF', description: 'Add a clearly labelled visible signature stamp.', icon: 'sign' },
      { href: '/pdf/images', label: 'PDF → Images', description: 'Export PDF pages as a ZIP of images.', icon: 'image' },
      { href: '/image-to-pdf', label: 'Images → PDF', description: 'Combine images into a PDF locally.', icon: 'pdf' },
      { href: '/pdf/text', label: 'PDF Text', description: 'Extract selectable text from a PDF.', icon: 'text' },
      { href: '/pdf/word', label: 'Text PDF → Word', description: 'Turn selectable PDF text into an editable DOCX.', icon: 'word' },
      { href: '/word-to-pdf', label: 'Word → PDF', description: 'Create a readable PDF from a DOCX document.', icon: 'pdf' },
      { href: '/image-to-word', label: 'Image → Word', description: 'Embed images in a new DOCX document.', icon: 'word' },
      { href: '/word-to-image', label: 'Word → Image', description: 'Render simplified DOCX text as page images.', icon: 'image' },
      { href: '/pdf/ocr', label: 'PDF OCR', description: 'Recognize and proofread scanned pages locally.', icon: 'ocr' },
    ],
  },
  {
    id: 'image-tools',
    title: 'Image Tools',
    icon: 'image',
    description: 'Convert, resize, crop, rotate, compress, and prepare your own images.',
    tools: [
      { href: '/image/converter', label: 'Image Converter', description: 'Convert between common image formats locally.', icon: 'image' },
      { href: '/image/resize', label: 'Image Resize', description: 'Resize images to explicit pixel dimensions.', icon: 'crop' },
      { href: '/image/compressor', label: 'Image Compressor', description: 'Reduce image quality or target file size.', icon: 'compress' },
      { href: '/image/crop', label: 'Image Crop', description: 'Crop with presets, numeric bounds, or a custom ratio.', icon: 'crop' },
      { href: '/image/rotate', label: 'Image Rotate', description: 'Rotate images by quarter turns or a custom angle.', icon: 'rotate' },
      { href: '/image/batch', label: 'Batch Images', description: 'Resize, crop, convert, or rotate up to 20 images.', icon: 'zip' },
      { href: '/background-remover', label: 'Background Remover', description: 'Remove a solid color or auto-crop a subject locally.', icon: 'background' },
    ],
  },
  {
    id: 'job-hunt',
    title: 'Job Hunt',
    icon: 'cv',
    description: 'Build applications, check keywords, and keep your job search moving.',
    tools: [
      { href: '/job-seekers', label: 'Job Seekers Hub', description: 'Open the complete job-search workspace.', icon: 'cv' },
      { href: '/cv-maker', label: 'CV Maker', description: 'Create a CV from your local profile.', icon: 'cv' },
      { href: '/cover-letter-maker', label: 'Cover Letter Maker', description: 'Write a letter for a specific role.', icon: 'document' },
      { href: '/application-bundle', label: 'Application Review', description: 'Review your CV and cover letter together.', icon: 'template' },
      { href: '/ats-checker', label: 'ATS Keyword Checker', description: 'Review CV and job-ad keyword overlap.', icon: 'ats' },
      { href: '/application-tracker', label: 'Application Tracker', description: 'Manage a private local job pipeline.', icon: 'tracker' },
      { href: '/passport-photo-maker', label: 'Passport Photo', description: 'Check worldwide photo requirements.', icon: 'passport' },
    ],
  },
  {
    id: 'students',
    title: 'Students',
    icon: 'account',
    description: 'Free grammar, writing, citation, flashcard, and study-planning tools.',
    tools: [
      { href: '/students', label: 'Students Hub', description: 'Open grammar, writing, flashcards, and planning tools.', icon: 'account' },
    ],
  },
  {
    id: 'seller',
    title: 'Seller',
    icon: 'seller',
    description: 'Create listing assets and organize your own brand.',
    tools: [
      { href: '/seller/studio', label: 'Seller Studio', description: 'Create listing packs and user-owned mockups.', icon: 'seller' },
      { href: '/brand-kit', label: 'Brand Kit', description: 'Export your logo, colors, details, and editable assets.', icon: 'brand' },
    ],
  },
  {
    id: 'translate-text',
    title: 'Translate & Text',
    icon: 'text',
    description: 'One unified hub for text, document, and image translation.',
    tools: [
      { href: '/translate', label: 'Translate & Text', description: 'Translate text with glossary protections and clear limits.', icon: 'text' },
      { href: '/translate/text', label: 'Text Translation', description: 'Open the text translation workspace.', icon: 'document' },
      { href: '/translate/document', label: 'Document Translation', description: 'Open document and spreadsheet translation mode.', icon: 'file' },
      { href: '/translate/image', label: 'Image Translation', description: 'Open image translation mode.', icon: 'image' },
    ],
  },
] as const;

export const FREE_TOOLS: readonly FreeTool[] = FREE_TOOL_GROUPS.flatMap((group) => group.tools);

export const FREE_TOOL_HREF_SET: ReadonlySet<string> = new Set(FREE_TOOLS.map((tool) => tool.href));

export function freeToolGroupForPath(path: string): FreeToolGroup | undefined {
  const normalized = path.split(/[?#]/, 1)[0].replace(/\/$/, '') || '/';
  return FREE_TOOL_GROUPS.find((group) => group.tools.some((tool) => tool.href === normalized));
}
