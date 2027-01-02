import { createTextPdf } from '@/lib/pdf-writer';
import type { ListingAudit } from '@/lib/seller-tools';

export async function createSellerKeywordReportPdf(input: { listing: string; themes: string; analysis: ListingAudit }): Promise<Blob> {
  if (!input.listing.trim()) throw new Error('Paste a listing before creating the report.');
  return createTextPdf({
    title: 'ApplyKit Seller Keyword Report',
    pages: [
      `SELLER KEYWORD REPORT\n\nListing draft\n${input.listing}\n\nNiche themes supplied by user\n${input.themes || 'None supplied'}\n\nBasic audit\nWords: ${input.analysis.wordCount}\nCharacters: ${input.analysis.characterCount}\nTheme coverage: ${input.analysis.themeCoverage === null ? 'Add themes' : `${input.analysis.themeCoverage}%`}\nMissing themes: ${input.analysis.missingThemes.join(', ') || 'None'}\nDuplicate terms: ${input.analysis.duplicateTerms.join(', ') || 'None'}\n\nChecklist\n${input.analysis.checklist.map((item) => `${item.complete ? '✓' : '○'} ${item.label}`).join('\n')}\n\n${input.analysis.disclaimer}`,
    ],
  });
}
