export class StudentInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StudentInputError';
  }
}

export function wordCount(value: string) {
  return value.trim() ? value.trim().split(/\s+/).length : 0;
}

function requireWords(value: string, maximum: number, label: string) {
  const count = wordCount(value);
  if (!count) throw new StudentInputError(`Enter ${label} first.`);
  if (count > maximum) {
    throw new StudentInputError(
      `You have exceeded the free ${maximum.toLocaleString('en-US')}-word limit for this tool: your text has ${count.toLocaleString('en-US')} words. ` +
      `Split the text and run it in parts to stay free, or open Pricing for credits and passes that cover the larger paid tools.`,
    );
  }
  return count;
}

function sentences(value: string) {
  return value.split(/(?<=[.!?])\s+|\n+/).map((sentence) => sentence.trim()).filter(Boolean);
}

export type GrammarIssue = { type: string; message: string; suggestion: string };

const COMMON_PATTERNS: Array<{ pattern: RegExp; suggestion: string; message: string }> = [
  { pattern: /\balot\b/gi, suggestion: 'a lot', message: '“alot” is usually written as two words.' },
  { pattern: /\b(could|should|would)\s+of\b/gi, suggestion: '$1 have', message: 'Use “have” after could/should/would, not “of”.' },
  { pattern: /\birregardless\b/gi, suggestion: 'regardless', message: 'Consider the standard form “regardless”.' },
];

/** Heuristic basic grammar review, not a human proofreading service. */
export function basicGrammarCheck(value: string) {
  requireWords(value, 2000, 'A grammar check');
  const issues: GrammarIssue[] = [];
  for (const item of COMMON_PATTERNS) {
    if (item.pattern.test(value)) {
      item.pattern.lastIndex = 0;
      issues.push({ type: 'common-pattern', message: item.message, suggestion: item.suggestion });
    }
    item.pattern.lastIndex = 0;
  }
  const repeated = value.match(/\b([A-Za-z]+)\s+\1\b/gi) ?? [];
  repeated.forEach((match) => issues.push({ type: 'repeated-word', message: `Repeated word: “${match}”.`, suggestion: 'Remove one of the repeated words.' }));
  const sentenceList = sentences(value);
  sentenceList.forEach((sentence, index) => {
    const first = sentence.match(/^[A-Za-z]/)?.[0];
    if (first && first === first.toLowerCase()) issues.push({ type: 'capitalisation', message: `Sentence ${index + 1} starts with a lowercase letter.`, suggestion: 'Capitalise the first word of the sentence.' });
    if (!/[.!?]["')\]]?$/.test(sentence) && sentenceList.length > 1) issues.push({ type: 'punctuation', message: `Sentence ${index + 1} has no clear ending punctuation.`, suggestion: 'Add a period, question mark, or exclamation mark.' });
    if (wordCount(sentence) > 35) issues.push({ type: 'readability', message: `Sentence ${index + 1} is longer than 35 words.`, suggestion: 'Consider splitting it into shorter sentences.' });
  });
  const passiveMatches = value.match(/\b(?:is|are|was|were|be|been|being)\s+[A-Za-z]+ed\b/gi) ?? [];
  if (passiveMatches.length) issues.push({ type: 'passive-voice', message: `${passiveMatches.length} possible passive-voice pattern${passiveMatches.length === 1 ? '' : 's'} found.`, suggestion: 'Review whether the actor should be named.' });
  const commonSpelling: Array<[RegExp, string]> = [[/\bteh\b/gi, 'the'], [/\brecieve\b/gi, 'receive'], [/\bdefinately\b/gi, 'definitely'], [/\bseperate\b/gi, 'separate']];
  commonSpelling.forEach(([pattern, correction]) => {
    if (pattern.test(value)) issues.push({ type: 'spelling', message: `Possible spelling pattern found; check “${correction}”.`, suggestion: correction });
    pattern.lastIndex = 0;
  });
  return { wordCount: wordCount(value), issues, label: 'Basic heuristic grammar check — not human proofreading.' };
}

export type CitationStyle = 'APA' | 'MLA' | 'Chicago' | 'Harvard';
export type CitationInput = {
  style: CitationStyle;
  authors: string;
  title: string;
  year: string;
  source: string;
  url?: string;
  accessedAt?: string;
};

function requiredCitationFields(input: CitationInput) {
  if (!input.authors.trim() || !input.title.trim() || !input.year.trim() || !input.source.trim()) {
    throw new StudentInputError('Enter authors, title, year, and source for the citation.');
  }
  if (!['APA', 'MLA', 'Chicago', 'Harvard'].includes(input.style)) throw new StudentInputError('Choose a supported citation style.');
}

export function formatCitation(input: CitationInput) {
  requiredCitationFields(input);
  const authors = input.authors.trim().replace(/\s+/g, ' ');
  const title = input.title.trim().replace(/\s+/g, ' ');
  const year = input.year.trim();
  const source = input.source.trim();
  const url = input.url?.trim();
  const accessed = input.accessedAt?.trim();
  switch (input.style) {
    case 'APA': return `${authors} (${year}). ${title}. ${source}${url ? `. ${url}` : ''}${accessed ? ` (Accessed ${accessed})` : ''}.`;
    case 'MLA': return `${authors}. “${title}.” ${source}, ${year}${url ? `, ${url}` : ''}${accessed ? `, accessed ${accessed}` : ''}.`;
    case 'Chicago': return `${authors}. “${title}.” ${source}, ${year}${url ? `. ${url}` : ''}${accessed ? `. Accessed ${accessed}` : ''}.`;
    case 'Harvard': return `${authors} (${year}) ‘${title}’, ${source}${url ? `. Available at: ${url}` : ''}${accessed ? ` (accessed ${accessed})` : ''}.`;
  }
}

export function citationBibTeX(input: CitationInput) {
  requiredCitationFields(input);
  const key = `${input.authors.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'author'}${input.year.replace(/[^0-9]/g, '') || 'nd'}`;
  const type = /article|journal/i.test(input.source) ? 'article' : 'misc';
  const fields = [
    `author = {${input.authors.trim()}}`,
    `title = {${input.title.trim()}}`,
    `year = {${input.year.trim()}}`,
    `howpublished = {${input.source.trim()}}`,
    ...(input.url ? [`url = {${input.url.trim()}}`] : []),
  ];
  return `@${type}{${key},\n  ${fields.join(',\n  ')}\n}`;
}

/** Deterministic RIS export mirroring citationBibTeX; same required fields. */
export function citationRIS(input: CitationInput) {
  requiredCitationFields(input);
  const authors = input.authors.split(/;|\band\b/).map((author) => author.trim()).filter(Boolean);
  const lines = [
    'TY  - GEN',
    ...authors.map((author) => `AU  - ${author}`),
    `TI  - ${input.title.trim()}`,
    `PY  - ${input.year.trim()}`,
    `T2  - ${input.source.trim()}`,
    ...(input.url?.trim() ? [`UR  - ${input.url.trim()}`] : []),
    ...(input.accessedAt?.trim() ? [`DA  - ${input.accessedAt.trim()}`] : []),
    'ER  - ',
  ];
  return lines.join('\n');
}

/** Deterministic extractive summary: frequent-word sentence scoring, no generation. */
export function extractiveSummary(value: string, maximumSummaryWords = 250) {
  requireWords(value, 1200, 'An extractive summary');
  if (!Number.isInteger(maximumSummaryWords) || maximumSummaryWords < 20 || maximumSummaryWords > 1200) throw new StudentInputError('Summary length must be between 20 and 1,200 words.');
  const sentenceList = sentences(value);
  if (!sentenceList.length) throw new StudentInputError('Enter text to summarize.');
  const frequencies = new Map<string, number>();
  listingWordsForStudents(value).forEach((word) => frequencies.set(word, (frequencies.get(word) ?? 0) + 1));
  const scored = sentenceList.map((sentence, index) => {
    const words = listingWordsForStudents(sentence);
    const score = words.reduce((total, word) => total + (frequencies.get(word) ?? 0), 0) / Math.max(1, words.length);
    return { sentence, index, score };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  const selected: typeof scored = [];
  let selectedWords = 0;
  for (const item of scored) {
    const count = wordCount(item.sentence);
    if (selectedWords + count > maximumSummaryWords) continue;
    selected.push(item); selectedWords += count;
    if (selectedWords >= maximumSummaryWords) break;
  }
  if (!selected.length) throw new StudentInputError('No complete sentence fits within the requested summary length. Increase the limit or shorten the source sentences.');
  selected.sort((a, b) => a.index - b.index);
  const summary = selected.map((item) => item.sentence).join(' ');
  return { summary, sourceWordCount: wordCount(value), summaryWordCount: wordCount(summary), label: 'Basic extractive summary — sentences are selected, not AI-written.' };
}

function listingWordsForStudents(value: string) {
  return value.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) ?? [];
}

export function buildEssayOutline(input: { topic: string; thesis: string; paragraphCount?: number }) {
  if (!input.topic.trim() || !input.thesis.trim()) throw new StudentInputError('Enter a topic and thesis statement.');
  const count = input.paragraphCount ?? 5;
  if (!Number.isInteger(count) || count < 3 || count > 12) throw new StudentInputError('Choose between 3 and 12 paragraphs.');
  const sections = [
    { heading: 'Introduction', prompt: `Hook, context, and thesis: ${input.thesis}` },
    ...Array.from({ length: Math.max(1, count - 2) }, (_, index) => ({ heading: `Body paragraph ${index + 1}`, prompt: `Present one point, evidence, and explanation that supports: ${input.thesis}` })),
    { heading: 'Conclusion', prompt: 'Restate the thesis in new words and summarize the main evidence.' },
  ];
  return { topic: input.topic.trim(), thesis: input.thesis.trim(), sections, label: 'Template outline only — no AI essay or homework solution.' };
}

export type PlagiarismPreview = {
  duplicateSentences: string[];
  missingCitationFlags: string[];
  label: string;
};

/** Quick duplicate/citation flags only; never claim a similarity percentage. */
export function plagiarismPreview(value: string): PlagiarismPreview {
  requireWords(value, 3000, 'A plagiarism preview');
  const sentenceList = sentences(value);
  const seen = new Map<string, number>();
  const duplicateSentences: string[] = [];
  sentenceList.forEach((sentence) => {
    const key = sentence.toLowerCase().replace(/[^a-z0-9]/g, '');
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count > 1) duplicateSentences.push(sentence);
  });
  const missingCitationFlags = sentenceList.filter((sentence) => /(?:\b(?:19|20)\d{2}\b|https?:\/\/|\b(?:Smith|Jones|Brown)\b)/.test(sentence) && !/(?:\(\d{4}\)|\[\d+\]|https?:\/\/|cite|citation|source)/i.test(sentence));
  return {
    duplicateSentences,
    missingCitationFlags,
    label: 'Quick preview — not a full report. In-browser duplicate-sentence and citation-flag checks only; it does not search the web and is not Turnitin-equivalent.',
  };
}

export type Flashcard = { id: string; front: string; back: string; box: number; dueAt: string | null };
export type FlashcardDeck = { id: string; name: string; cards: Flashcard[] };

export function parseFlashcardImport(value: string): Array<{ front: string; back: string }> {
  const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const cards: Array<{ front: string; back: string }> = [];
  for (const line of lines) {
    const parts = line.includes('|') ? line.split('|') : line.includes(',') ? line.split(',') : line.split(/\s+[:\-]\s+/);
    if (parts.length < 2) throw new StudentInputError('Use “front, back” CSV rows or “front | back” lines.');
    const front = parts.shift()?.trim() ?? '';
    const back = parts.join(',').trim();
    if (!front || !back) throw new StudentInputError('Each flashcard needs a front and back.');
    cards.push({ front, back });
  }
  if (!cards.length) throw new StudentInputError('Paste at least one flashcard.');
  return cards;
}

export function automaticFlashcards(value: string): Array<{ front: string; back: string }> {
  const cards: Array<{ front: string; back: string }> = [];
  for (const line of value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)) {
    const definition = line.match(/^([^:]+):\s*(.+)$/);
    if (definition) { cards.push({ front: definition[1].trim(), back: definition[2].trim() }); continue; }
    const cloze = line.match(/^(.+?)\s+is\s+(.+)$/i);
    if (cloze) cards.push({ front: `${cloze[1]} is ___`, back: cloze[2].trim() });
  }
  if (!cards.length) throw new StudentInputError('Use “term: definition” lines or sentences containing “is” for automatic cards.');
  return cards;
}

export function makeDeck(name: string, cards: Array<{ front: string; back: string }>, id = crypto.randomUUID()): FlashcardDeck {
  if (!name.trim()) throw new StudentInputError('Enter a deck name.');
  if (!cards.length) throw new StudentInputError('Add at least one flashcard.');
  return { id, name: name.trim(), cards: cards.map((card, index) => ({ id: `${id}-${index + 1}`, front: card.front.trim(), back: card.back.trim(), box: 0, dueAt: null })) };
}

export type PracticeQuestion = {
  id: string;
  type: 'multiple-choice' | 'true-false' | 'fill-blank';
  prompt: string;
  options?: string[];
  answer: string;
};

export function practiceTestFromDeck(deck: FlashcardDeck): PracticeQuestion[] {
  if (!deck.cards.length) throw new StudentInputError('Create a deck before starting a practice test.');
  return deck.cards.map((card, index) => {
    const type = index % 3 === 0 ? 'multiple-choice' as const : index % 3 === 1 ? 'true-false' as const : 'fill-blank' as const;
    if (type === 'multiple-choice') {
      const other = deck.cards[(index + 1) % deck.cards.length]?.back ?? 'Not sure';
      return { id: card.id, type, prompt: card.front, options: [card.back, other].filter((value, position, all) => all.indexOf(value) === position), answer: card.back };
    }
    if (type === 'true-false') return { id: card.id, type, prompt: `${card.front}: ${card.back}`, options: ['True', 'False'], answer: 'True' };
    return { id: card.id, type, prompt: `${card.front} — complete the missing information.`, answer: card.back };
  });
}

export function nextReviewDate(card: Pick<Flashcard, 'box'>, rating: 'again' | 'good' | 'easy', now = new Date()) {
  const box = rating === 'again' ? 0 : rating === 'good' ? Math.min(5, card.box + 1) : Math.min(6, card.box + 2);
  const days = [0, 1, 3, 7, 14, 30, 60][box];
  return { box, dueAt: new Date(now.getTime() + days * 86_400_000).toISOString() };
}

export function cornellNotes(notes: string, cues = '', summary = '') {
  if (!notes.trim()) throw new StudentInputError('Enter your own study notes.');
  return { notes: notes.trim(), cues: cues.trim(), summary: summary.trim(), label: 'Private Cornell notes — no public/shared library.' };
}

export function examPlanner(examDate: string, studyDays = 7) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) throw new StudentInputError('Enter a valid exam date.');
  const end = new Date(`${examDate}T00:00:00.000Z`);
  if (Number.isNaN(end.getTime()) || end.toISOString().slice(0, 10) !== examDate) throw new StudentInputError('Enter a valid exam date.');
  if (!Number.isInteger(studyDays) || studyDays < 1 || studyDays > 365) throw new StudentInputError('Choose between 1 and 365 study days.');
  return Array.from({ length: studyDays }, (_, index) => ({
    day: index + 1,
    date: new Date(end.getTime() - (studyDays - index - 1) * 86_400_000).toISOString().slice(0, 10),
    task: index === studyDays - 1 ? 'Final review and logistics' : `Review notes, flashcards, and practice ${index + 1}`,
  }));
}
