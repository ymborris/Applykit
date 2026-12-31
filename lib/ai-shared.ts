/**
 * Pure, client-safe AI generation helpers shared by the server routes and the
 * browser tools: unit labels, the shared word counter, and the strict output
 * parsers. No provider, database, or Node-only imports live here.
 */

export const AI_UNIT_LABELS: Record<string, string> = {
  'plagiarism-report': 'Full web-similarity report',
  'ai-essay': 'AI essay draft',
  'advanced-grammar': 'AI grammar rewrite',
  'ai-summary': 'AI summary',
  'ai-flashcards': 'AI flashcards',
  'ai-practice-test': 'AI practice test',
  paraphraser: 'AI paraphrase',
  'seller-keyword-ai': 'Keyword research assistant',
  'listing-improver': 'Listing improver',
  'review-insights-ai': 'Review insights summary',
};

/** Deterministic word counter shared by routes, tests, and the tools. */
export function countWords(value: string): number {
  return value.toLowerCase().match(/[a-z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u0dff\u3040-\u30ff\u4e00-\u9fff][a-z0-9\u00c0-\u024f\u0400-\u04ff\u0600-\u06ff\u0900-\u0dff\u3040-\u30ff\u4e00-\u9fff'’-]*/g)?.length ?? 0;
}

/** Parse the strict "term :: definition" flashcard contract. */
export function parseAiFlashcards(text: string): Array<{ front: string; back: string }> {
  const cards: Array<{ front: string; back: string }> = [];
  for (const line of text.replace(/\r/g, '').split('\n').map((line) => line.trim()).filter(Boolean)) {
    const match = line.match(/^(.+?)\s*::\s*(.+)$/);
    if (!match) continue;
    const front = match[1].replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim();
    const back = match[2].trim();
    if (front && back) cards.push({ front, back });
  }
  return cards;
}

export type AiPracticeQuestion = {
  kind: 'mc' | 'tf' | 'fb';
  prompt: string;
  options?: string[];
  answer: string;
};

/** Parse the strict MC/TF/FB practice-test contract; unsupported lines are dropped. */
export function parseAiPracticeTest(text: string): AiPracticeQuestion[] {
  const questions: AiPracticeQuestion[] = [];
  for (const line of text.replace(/\r/g, '').split('\n').map((line) => line.trim()).filter(Boolean)) {
    if (/^MC\s*\|/i.test(line)) {
      const parts = line.split('|').map((part) => part.trim());
      if (parts.length >= 7 && /^[A-D]$/i.test(parts[6])) {
        questions.push({ kind: 'mc', prompt: parts[1], options: parts.slice(2, 6), answer: parts[6].toUpperCase() });
      }
    } else if (/^TF\s*\|/i.test(line)) {
      const parts = line.split('|').map((part) => part.trim());
      if (parts.length >= 4 && /^(True|False)$/i.test(parts[3])) {
        questions.push({ kind: 'tf', prompt: parts[1], options: ['True', 'False'], answer: /^true$/i.test(parts[3]) ? 'True' : 'False' });
      }
    } else if (/^FB\s*\|/i.test(line)) {
      const parts = line.split('|').map((part) => part.trim());
      if (parts.length >= 3 && parts[2]) questions.push({ kind: 'fb', prompt: parts[1], answer: parts[2] });
    }
  }
  return questions;
}

/** Split the "CORRECTED TEXT / ---- / CHANGES" grammar contract. */
export function parseAiGrammarRewrite(text: string): { corrected: string; changes: string[] } {
  const normalized = text.replace(/\r/g, '');
  const split = normalized.split(/^----\s*$/m);
  const head = (split[0] ?? '').replace(/^CORRECTED TEXT\s*/i, '').trim();
  const changesSection = split.slice(1).join('\n').replace(/^CHANGES\s*/i, '');
  const changes = changesSection.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('-'));
  return { corrected: head || normalized.trim(), changes };
}

const PEEK_STOP_WORDS = new Set(['the', 'and', 'a', 'of', 'to', 'in', 'is', 'that', 'it', 'was', 'for', 'on', 'are', 'as', 'with', 'this', 'be', 'by', 'from', 'or', 'an', 'which', 'their', 'has', 'have', 'were', 'not', 'but', 'they', 'we', 'you', 'he', 'she', 'its', 'at', 'also']);

/**
 * Picks the most distinctive sentences for web search: longer sentences built
 * mostly from content words are likeliest to match real sources verbatim.
 * Shared by the free AI plagiarism peek route and its tests.
 */
export function distinctiveQueries(text: string, limit = 3): string[] {
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim()).filter((sentence) => sentence.length >= 40);
  const scored = sentences.map((sentence) => {
    const words = sentence.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
    const content = words.filter((word) => !PEEK_STOP_WORDS.has(word));
    const ratio = words.length ? content.length / words.length : 0;
    return { sentence, score: content.length * 2 + ratio * 10 };
  }).sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const queries: string[] = [];
  for (const { sentence } of scored) {
    const query = `"${sentence.slice(0, 140).trim()}"`;
    const key = query.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    queries.push(query);
    if (queries.length >= limit) break;
  }
  return queries;
}
