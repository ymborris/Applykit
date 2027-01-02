import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  automaticFlashcards,
  basicGrammarCheck,
  citationBibTeX,
  cornellNotes,
  examPlanner,
  extractiveSummary,
  formatCitation,
  makeDeck,
  nextReviewDate,
  parseFlashcardImport,
  practiceTestFromDeck,
  wordCount,
} from '@/lib/students';
import { createFlashcardDeckPdf } from '@/lib/students-pdf';

describe('Students Hub deterministic tools', () => {
  it('checks heuristic grammar issues and enforces the free input limit', () => {
    const result = basicGrammarCheck('teh cat cat sat. could of been fine.');
    expect(result.issues.map((issue) => issue.type)).toEqual(expect.arrayContaining(['spelling', 'repeated-word', 'common-pattern']));
    expect(() => basicGrammarCheck(Array.from({ length: 2001 }, () => 'word').join(' '))).toThrow('2,000');
    expect(wordCount('  one two\nthree ')).toBe(3);
  });

  it('keeps extractive summaries within the requested word limit', () => {
    const result = extractiveSummary('Cats sleep. Cats sleep deeply. Dogs run.', 20);
    expect(result.summaryWordCount).toBeLessThanOrEqual(20);
    expect(result.summary).toContain('Cats');
    expect(() => extractiveSummary('This sentence is deliberately much longer than twenty words and should not be truncated because every complete sentence exceeds the requested limit for this test.', 20)).toThrow('No complete sentence');
  });

  it('formats user-supplied citations without inventing source data', () => {
    const input = { style: 'APA' as const, authors: 'Smith, J.', title: 'Study', year: '2026', source: 'Journal', url: 'https://example.test' };
    expect(formatCitation(input)).toContain('Smith, J. (2026). Study.');
    expect(citationBibTeX(input)).toContain('@article{');
    expect(() => formatCitation({ ...input, title: '' })).toThrow('Enter authors');
  });

  it('creates deterministic decks, practice questions, and spaced reviews', () => {
    expect(parseFlashcardImport('front, back\nother | answer')).toHaveLength(2);
    expect(automaticFlashcards('photosynthesis: conversion of light')).toHaveLength(1);
    const deck = makeDeck('Biology', [{ front: 'Cell', back: 'Basic unit' }, { front: 'DNA', back: 'Genetic material' }], 'deck-1');
    const questions = practiceTestFromDeck(deck);
    expect(questions.find((question) => question.type === 'true-false')?.answer).toBe('True');
    expect(nextReviewDate({ box: 0 }, 'good', new Date('2026-01-01T00:00:00Z')).dueAt).toBe('2026-01-02T00:00:00.000Z');
  });

  it('validates private notes and exam planning dates', () => {
    expect(cornellNotes('My notes', 'Cue', 'Summary').notes).toBe('My notes');
    expect(examPlanner('2026-12-31', 2).map((item) => item.date)).toEqual(['2026-12-30', '2026-12-31']);
    expect(() => examPlanner('2026-02-31')).toThrow('valid exam date');
    expect(() => examPlanner('2026-12-31', 0)).toThrow('1 and 365');
  });

  it('creates a readable printable deck PDF locally', async () => {
    const deck = makeDeck('Print deck', [{ front: 'Front', back: 'Back' }], 'pdf-deck');
    const pdf = await PDFDocument.load(new Uint8Array(await (await createFlashcardDeckPdf(deck)).arrayBuffer()));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(pdf.getTitle()).toContain('Print deck');
  });
});
