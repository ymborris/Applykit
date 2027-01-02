import { createTextPdf } from '@/lib/pdf-writer';
import type { FlashcardDeck } from '@/lib/students';

export async function createFlashcardDeckPdf(deck: FlashcardDeck): Promise<Blob> {
  if (!deck.cards.length) throw new Error('Add at least one flashcard before exporting.');
  return createTextPdf({
    title: `${deck.name} — ApplyKit flashcards`,
    pages: deck.cards.map((card, index) => `Card ${index + 1}\n\nFRONT\n${card.front}\n\nBACK\n${card.back}`),
    fontSize: 13,
  });
}
