'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { StudentsUploadPanel } from '@/components/students-upload';
import { OutputFormatPicker } from '@/components/output-format-picker';
import { AiGenerateButton } from '@/components/ai-generation';
import { countWords, parseAiFlashcards, parseAiGrammarRewrite, parseAiPracticeTest, type AiPracticeQuestion } from '@/lib/ai-shared';
import { downloadBlob } from '@/lib/image';
import { createFlashcardDeckPdf } from '@/lib/students-pdf';
import {
  automaticFlashcards,
  basicGrammarCheck,
  buildEssayOutline,
  citationBibTeX,
  citationRIS,
  cornellNotes,
  examPlanner,
  extractiveSummary,
  formatCitation,
  makeDeck,
  nextReviewDate,
  parseFlashcardImport,
  plagiarismPreview,
  practiceTestFromDeck,
  wordCount,
  type CitationStyle,
  type FlashcardDeck,
  type PracticeQuestion,
} from '@/lib/students';
import { useSupabaseSession } from '@/lib/use-supabase-session';

type HubTab = 'grammar' | 'citations' | 'summary' | 'outline' | 'plagiarism' | 'flashcards' | 'practice' | 'notes' | 'ai';

const tabs: Array<{ id: HubTab; label: string }> = [
  { id: 'grammar', label: 'Grammar' }, { id: 'citations', label: 'Citations' },
  { id: 'summary', label: 'Summarizer' }, { id: 'outline', label: 'Essay outline' },
  { id: 'plagiarism', label: 'Plagiarism preview' }, { id: 'flashcards', label: 'Flashcards' },
  { id: 'practice', label: 'Practice test' }, { id: 'notes', label: 'Notes & planner' },
  { id: 'ai', label: 'AI tools (locked)' },
];

function Field({ id, label, value, onChange, rows = 5, type = 'text' }: { id: string; label: string; value: string; onChange: (value: string) => void; rows?: number; type?: string }) {
  return <div className="field"><label htmlFor={id}>{label}</label>{type === 'textarea' ? <textarea id={id} rows={rows} value={value} onChange={(event) => onChange(event.target.value)} /> : <input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} />}</div>;
}

function GrammarTool() {
  const [text, setText] = useState('');
  const [result, setResult] = useState<ReturnType<typeof basicGrammarCheck> | null>(null);
  const [error, setError] = useState('');
  return <section className="card"><span className="eyebrow">FREE · UP TO 2,000 WORDS</span><h2>Basic Grammar Checker</h2><p className="small muted">Heuristic spelling, punctuation, capitalisation, repeated-word, common-pattern, passive-voice, and readability flags. Not human proofreading.</p><StudentsUploadPanel onText={(value) => { setText(value); setResult(null); }} /><Field id="grammar-text" label="Your text" value={text} onChange={(value) => { setText(value); setResult(null); }} rows={12} type="textarea" />{error ? <div className="notice notice-error">{error}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={() => { try { setResult(basicGrammarCheck(text)); setError(''); } catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Check the text.'); } }} disabled={!text.trim()}>Check grammar free</button><span className="small muted">{wordCount(text)} / 2,000 words</span></div>{result ? <div className="research-result"><p><strong>{result.wordCount} words · {result.issues.length} review flag{result.issues.length === 1 ? '' : 's'}</strong></p>{result.issues.length ? <ul className="file-list">{result.issues.map((issue, index) => <li key={`${issue.type}-${index}`}><span><strong>{issue.type}</strong> · {issue.message}</span><span>{issue.suggestion}</span></li>)}</ul> : <div className="notice notice-success">No heuristic issues found. Review the text yourself.</div>}<p className="small muted">{result.label}</p><OutputFormatPicker document={{ slug: 'grammar-report', title: 'Grammar check report', paragraphs: [`${result.wordCount} words · ${result.issues.length} review flag${result.issues.length === 1 ? '' : 's'}`, ...result.issues.map((issue) => `${issue.type}: ${issue.message}${issue.suggestion ? ` — suggestion: ${issue.suggestion}` : ''}`)], footer: result.label }} /></div> : null}</section>;
}

function CitationTool() {
  const [style, setStyle] = useState<CitationStyle>('APA');
  const [form, setForm] = useState({ authors: '', title: '', year: '', source: '', url: '', accessedAt: '' });
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const input = { ...form, style };
  function generate() { try { setOutput(formatCitation(input)); setError(''); } catch (caught) { setOutput(''); setError(caught instanceof Error ? caught.message : 'Check the citation fields.'); } }
  function download(contents: string, filename: string, type: string) { downloadBlob(new Blob([contents], { type }), filename); }
  return <section className="card"><span className="eyebrow">FREE · USER-PROVIDED SOURCE</span><h2>Citation Generator</h2><p className="small muted">APA, MLA, Chicago, or Harvard. Review every field before using a citation.</p><div className="field"><label htmlFor="citation-style">Style</label><select id="citation-style" value={style} onChange={(event) => { setStyle(event.target.value as CitationStyle); setOutput(''); }}><option>APA</option><option>MLA</option><option>Chicago</option><option>Harvard</option></select></div><div className="form-row"><Field id="citation-authors" label="Authors" value={form.authors} onChange={(value) => setForm({ ...form, authors: value })} /><Field id="citation-title" label="Title" value={form.title} onChange={(value) => setForm({ ...form, title: value })} /></div><div className="form-row"><Field id="citation-year" label="Year" value={form.year} onChange={(value) => setForm({ ...form, year: value })} /><Field id="citation-source" label="Source / publication" value={form.source} onChange={(value) => setForm({ ...form, source: value })} /></div><Field id="citation-url" label="URL (optional)" value={form.url} onChange={(value) => setForm({ ...form, url: value })} /><Field id="citation-accessed" label="Accessed date (optional)" value={form.accessedAt} onChange={(value) => setForm({ ...form, accessedAt: value })} type="date" />{error ? <div className="notice notice-error">{error}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={generate}>Generate citation</button>{output ? <><button className="button button-secondary" type="button" onClick={() => download(output, 'applykit-citation.txt', 'text/plain')}>Download .txt</button><button className="button button-secondary" type="button" onClick={() => { try { download(citationBibTeX(input), 'applykit-citation.bib', 'application/x-bibtex'); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create BibTeX.'); } }}>Download BibTeX</button><button className="button button-secondary" type="button" onClick={() => { try { download(citationRIS(input), 'applykit-citation.ris', 'application/x-research-info-systems'); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create RIS.'); } }}>Download RIS</button></> : null}</div>{output ? <><div className="document-preview" style={{ marginTop: 16 }}>{output}</div><OutputFormatPicker document={{ slug: 'citation', title: 'Citation', paragraphs: [output], footer: `${style} citation generated from your fields — review before use.` }} /></> : null}</section>;
}

function SummaryTool() {
  const [text, setText] = useState('');
  const [length, setLength] = useState('250');
  const [result, setResult] = useState<ReturnType<typeof extractiveSummary> | null>(null);
  const [error, setError] = useState('');
  return <section className="card"><span className="eyebrow">FREE · EXTRACTIVE</span><h2>Basic Extractive Summarizer</h2><p className="small muted">Selects existing sentences using deterministic word-frequency scoring. Source limit: 1,200 words. No AI-written summary.</p><StudentsUploadPanel onText={(value) => { setText(value.slice(0, 12000)); setResult(null); }} /><Field id="summary-text" label="Source document" value={text} onChange={(value) => { setText(value); setResult(null); }} rows={12} type="textarea" /><div className="field"><label htmlFor="summary-length">Maximum summary words</label><input id="summary-length" type="number" min="20" max="1200" value={length} onChange={(event) => setLength(event.target.value)} /></div>{error ? <div className="notice notice-error">{error}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={() => { try { setResult(extractiveSummary(text, Number(length))); setError(''); } catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Could not summarize.'); } }} disabled={!text.trim()}>Create free summary</button><span className="small muted">{wordCount(text)} / 1,200 source words</span></div>{result ? <div className="research-result"><p><strong>{result.summaryWordCount} summary words</strong> from {result.sourceWordCount} source words</p><div className="document-preview">{result.summary}</div><p className="small muted">{result.label}</p><OutputFormatPicker document={{ slug: 'summary', title: 'Extractive summary', paragraphs: [result.summary], footer: `${result.label} Source: ${result.sourceWordCount} words.` }} /></div> : null}</section>;
}

function OutlineTool() {
  const [topic, setTopic] = useState('');
  const [thesis, setThesis] = useState('');
  const [count, setCount] = useState('5');
  const [result, setResult] = useState<ReturnType<typeof buildEssayOutline> | null>(null);
  const [error, setError] = useState('');
  return <section className="card"><span className="eyebrow">FREE · NO AI</span><h2>Essay Outline Builder</h2><p className="small muted">Template paragraphs only; no essay writing or homework solution. Upload source material to seed the thesis field — review and trim it yourself.</p><StudentsUploadPanel onText={(value) => { setThesis(value.slice(0, 4000)); }} label="Upload essay source material" hint="PDF, DOCX, TXT, MD, or image · read locally · text lands in the thesis field for you to edit" /><Field id="outline-topic" label="Topic" value={topic} onChange={setTopic} /><Field id="outline-thesis" label="Thesis statement / source material" value={thesis} onChange={setThesis} rows={3} type="textarea" /><div className="field"><label htmlFor="outline-count">Paragraph count</label><input id="outline-count" type="number" min="3" max="12" value={count} onChange={(event) => setCount(event.target.value)} /></div>{error ? <div className="notice notice-error">{error}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={() => { try { setResult(buildEssayOutline({ topic, thesis, paragraphCount: Number(count) })); setError(''); } catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Check the outline inputs.'); } }} disabled={!topic.trim() || !thesis.trim()}>Build outline</button></div>{result ? <div className="research-result"><h3>{result.topic}</h3><p><strong>Thesis:</strong> {result.thesis}</p><ol>{result.sections.map((section) => <li key={section.heading}><strong>{section.heading}</strong><p className="small">{section.prompt}</p></li>)}</ol><p className="small muted">{result.label}</p><OutputFormatPicker document={{ slug: 'essay-outline', title: `Essay outline: ${result.topic}`, paragraphs: [`Thesis: ${result.thesis}`, ...result.sections.map((section) => `${section.heading} — ${section.prompt}`)], footer: result.label }} /></div> : null}</section>;
}

function PlagiarismTool() {
  const [text, setText] = useState('');
  const [result, setResult] = useState<ReturnType<typeof plagiarismPreview> | null>(null);
  const [error, setError] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiReport, setAiReport] = useState('');
  const [aiQueries, setAiQueries] = useState<string[]>([]);
  const [aiCached, setAiCached] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [aiError, setAiError] = useState('');

  async function runAiPeek() {
    setAiBusy(true); setAiError(''); setAiNotice(''); setAiReport('');
    try {
      const response = await fetch('/api/ai/plagiarism-peek', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const data = await response.json().catch(() => null) as { report?: string; cached?: boolean; queries?: string[]; message?: string; error?: string } | null;
      if (response.status === 401) throw new Error('Sign in (and confirm your email) first — the free AI check is account-gated. Create a free account on the Account page.');
      if (response.status === 429) throw new Error(data?.error || 'You have used all five free AI previews for this hour.');
      if (!response.ok || !data?.report) throw new Error(data?.error || data?.message || 'The AI preview could not run right now.');
      setAiReport(data.report);
      setAiQueries(Array.isArray(data.queries) ? data.queries : []);
      setAiCached(data.cached === true);
      setAiNotice('Free AI check used: first 500 words, web-searched distinctive phrases, reviewed by the AI provider.');
    } catch (caught) {
      setAiError(caught instanceof Error ? caught.message : 'The AI preview could not run right now.');
    } finally { setAiBusy(false); }
  }

  return <section className="card"><span className="eyebrow">FREE · QUICK PREVIEW</span><h2>Plagiarism Preview</h2><div className="notice notice-warning"><strong>Deterministic preview — clearly not Turnitin.</strong><p className="small">Runs entirely in this browser: duplicate-sentence detection (normalized exact repeats) and basic missing-citation flags. It does <strong>not search the web</strong>, shows no similarity percentage, and makes no AI-detector claim. Paraphrased or source-matched text will not be detected by this local check.</p></div><StudentsUploadPanel onText={(value) => { setText(value); setResult(null); }} /><Field id="plagiarism-text" label="Own document text" value={text} onChange={(value) => { setText(value); setResult(null); }} rows={12} type="textarea" />{error ? <div className="notice notice-error">{error}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={() => { try { setResult(plagiarismPreview(text)); setError(''); } catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Check the document.'); } }} disabled={!text.trim()}>Run quick preview</button><button className="button button-secondary" type="button" onClick={runAiPeek} disabled={aiBusy || text.trim().split(/\s+/).length < 20}>{aiBusy ? 'Checking the web…' : 'AI web check — free, first 500 words'}</button></div>{aiNotice ? <div className="notice notice-success" role="status"><p className="small">{aiNotice}{aiCached ? ' (exact repeat — cached result)' : ''}</p></div> : null}{aiError ? <div className="notice notice-error" role="alert">{aiError}</div> : null}{aiReport ? <div className="research-result"><h3>AI web-similarity report (beta)</h3><p className="small" style={{ whiteSpace: 'pre-line' }}>{aiReport}</p>{aiQueries.length ? <p className="small muted">Web queries run: {aiQueries.join(' · ')}</p> : null}<div className="notice notice-secondary"><strong>Need the full document?</strong><p className="small">The paid AI web-similarity report covers any length: <strong>1 credit per 3,000-word block (≤ $0.70)</strong> — a fraction of the $10–30 per-report industry standard. Start it from the Students AI export with credits or a pass.</p></div><OutputFormatPicker document={{ slug: 'plagiarism-peek', title: 'AI web-similarity preview (beta)', paragraphs: aiReport.split('\n') }} /></div> : null}{result ? <div className="research-result"><h3>Duplicate sentences</h3><p className="small">{result.duplicateSentences.length ? result.duplicateSentences.join('\n') : 'None detected within this draft.'}</p><h3>Possible missing citations</h3><p className="small">{result.missingCitationFlags.length ? result.missingCitationFlags.join('\n') : 'No flags from this basic check.'}</p><p className="small muted">{result.label}</p><OutputFormatPicker document={{ slug: 'plagiarism-preview', title: 'Originality preview (in-browser)', paragraphs: [`Duplicate sentences (${result.duplicateSentences.length}):`, ...(result.duplicateSentences.length ? result.duplicateSentences : ['None detected within this draft.']), `Possible missing citations (${result.missingCitationFlags.length}):`, ...(result.missingCitationFlags.length ? result.missingCitationFlags : ['No flags from this basic check.'])], footer: `${result.label} No similarity percentage is produced.` }} /></div> : null}</section>;
}

function FlashcardsTool({ onDeckChange }: { onDeckChange: (deck: FlashcardDeck | null) => void }) {
  const { session } = useSupabaseSession();
  const [deck, setDeck] = useState<FlashcardDeck | null>(null);
  const [name, setName] = useState('My study deck');
  const [importText, setImportText] = useState('');
  const [flipped, setFlipped] = useState(false);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => { onDeckChange(deck); }, [deck, onDeckChange]);
  useEffect(() => {
    try { const saved = localStorage.getItem('applykit-student-deck'); if (saved) { const parsed = JSON.parse(saved) as FlashcardDeck; setDeck(parsed); setName(parsed.name); } } catch { /* optional local save */ }
  }, []);
  useEffect(() => {
    if (!session) return;
    void fetch('/api/students/decks', { headers: { Authorization: `Bearer ${session.access_token}` } }).then(async (response) => {
      if (!response.ok) return;
      const body = await response.json() as { deck?: FlashcardDeck | null };
      if (body.deck) { setDeck(body.deck); setName(body.deck.name); }
    }).catch(() => undefined);
  }, [session]);
  function create(auto: boolean) {
    try {
      const cards = auto ? automaticFlashcards(importText) : parseFlashcardImport(importText);
      const next = makeDeck(name, cards); setDeck(next); setIndex(0); setFlipped(false); setError(''); setNotice(auto ? 'Deterministic definition/cloze cards created.' : 'Deck created from your own cards.');
      localStorage.setItem('applykit-student-deck', JSON.stringify(next));
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create the deck.'); }
  }
  async function save() {
    if (!deck) return;
    if (!session) { setError('Sign in to save this deck to your account.'); return; }
    const response = await fetch('/api/students/decks', { method: 'PUT', headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ deck }) });
    const body = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) { setError(body.error ?? 'Could not save the deck.'); return; }
    setNotice('Deck saved privately to your account.'); setError('');
  }
  const card = deck?.cards[index];
  function rate(rating: 'again' | 'good' | 'easy') {
    if (!deck || !card) return;
    const review = nextReviewDate(card, rating);
    const next = { ...deck, cards: deck.cards.map((item) => item.id === card.id ? { ...item, ...review } : item) };
    setDeck(next); localStorage.setItem('applykit-student-deck', JSON.stringify(next)); setFlipped(false); setIndex((current) => (current + 1) % next.cards.length);
  }
  return <section className="card"><span className="eyebrow">FREE · PRIVATE DECKS</span><h2>Flashcards Studio</h2><p className="small muted">Manual decks, CSV/paste import, deterministic definition and cloze cards, flip/match/learn-style review, and simple spaced repetition on your own decks. No URL scraping or public library.</p><Field id="deck-name" label="Deck name" value={name} onChange={setName} /><StudentsUploadPanel onText={(value) => { setImportText(value); setNotice(''); setError(''); }} label="Upload deck source document" hint="PDF, DOCX, TXT, MD, or image · read locally · text lands in the cards field" /><Field id="deck-import" label="Cards: front, back (CSV) or front | back; auto mode accepts term: definition" value={importText} onChange={setImportText} rows={8} type="textarea" /><div className="form-actions"><button className="button button-primary" type="button" onClick={() => create(false)}>Create manual deck</button><button className="button button-secondary" type="button" onClick={() => create(true)}>Create deterministic auto-cards</button>{deck ? <><button className="button button-secondary" type="button" onClick={() => { void save(); }} disabled={!session}>Save to account</button><OutputFormatPicker paid={{ tool: 'flashcard-pdf', label: 'Download deck — 1 credit', documentName: 'printable flashcard deck', revision: JSON.stringify(deck) }} buildPdf={async () => createFlashcardDeckPdf(deck)} document={{ slug: 'applykit-flashcards', title: deck.name, paragraphs: deck.cards.map((item, cardIndex) => `${cardIndex + 1}. ${item.front} — ${item.back}`), footer: 'ApplyKit flashcard deck' }} /></> : null}</div>{error ? <div className="notice notice-error">{error}</div> : null}{notice ? <div className="notice notice-success">{notice}</div> : null}{card ? <div className="research-result"><p className="small muted">Card {index + 1} of {deck?.cards.length} · box {card.box}</p><div className="document-preview" style={{ minHeight: 140 }}><strong>Front</strong><p>{card.front}</p>{flipped ? <><hr /><strong>Back</strong><p>{card.back}</p></> : null}</div><div className="form-actions"><button className="button button-secondary" type="button" onClick={() => setFlipped((value) => !value)}>{flipped ? 'Hide answer' : 'Flip card'}</button>{flipped ? <><button className="button button-secondary" type="button" onClick={() => rate('again')}>Again</button><button className="button button-primary" type="button" onClick={() => rate('good')}>Good</button><button className="button button-secondary" type="button" onClick={() => rate('easy')}>Easy</button></> : null}</div></div> : null}</section>;
}

function PracticeTool({ deck }: { deck: FlashcardDeck | null }) {
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [uploadedDeck, setUploadedDeck] = useState<FlashcardDeck | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const effectiveDeck = deck ?? uploadedDeck;
  useEffect(() => setQuestions([]), [deck]);
  function createTest() {
    if (!effectiveDeck) return;
    try { setQuestions(practiceTestFromDeck(effectiveDeck)); setError(''); }
    catch (caught) { setQuestions([]); setError(caught instanceof Error ? caught.message : 'Could not create the test.'); }
  }
  return <section className="card">
    <span className="eyebrow">FREE · DETERMINISTIC</span><h2>Practice Test from Deck</h2>
    <p className="small muted">Creates multiple-choice, true/false, and fill-blank questions from your own deck. No URL scraping.</p>
    {!effectiveDeck ? <>
      <div className="notice">Create a flashcard deck first, or upload a study document here to auto-build deterministic term/definition cards for the test.</div>
      <StudentsUploadPanel onText={(value) => {
        try {
          const cards = automaticFlashcards(value);
          const next = makeDeck(`Practice: ${new Date().toISOString().slice(0, 10)}`, cards);
          setUploadedDeck(next); setQuestions([]); setError(''); setNotice(`${cards.length} deterministic card${cards.length === 1 ? '' : 's'} built locally from the document.`);
        } catch (caught) { setNotice(''); setError(caught instanceof Error ? caught.message : 'The document could not be turned into cards.'); }
      }} label="Upload a study document for the test" hint="term: definition lines work best · PDF, DOCX, TXT, MD, or image · read locally" />
    </> : <>
      <div className="form-actions"><button className="button button-primary" type="button" onClick={createTest}>Create practice test</button></div>
      {error ? <div className="notice notice-error">{error}</div> : null}
      {questions.length ? <ol>{questions.map((question) => <li key={question.id} style={{ marginBottom: 16 }}>
        <strong>{question.prompt}</strong>
        {question.options ? <div className="form-actions">{question.options.map((option) => <label className="checkbox-row" key={option}><input type="radio" name={question.id} value={option} /> {option}</label>)}</div> : null}
        <p className="small muted">Answer: {question.answer}</p>
      </li>)}</ol> : null}
      {notice ? <div className="notice notice-success">{notice}</div> : null}
      {questions.length ? <OutputFormatPicker document={{ slug: 'practice-test', title: 'Practice test', paragraphs: questions.map((question) => `${question.prompt}${question.options ? ` — options: ${question.options.join(' / ')}` : ''} — Answer: ${question.answer}`), footer: 'Deterministic practice questions from your own deck.' }} /> : null}
    </>}
  </section>;
}

function NotesTool() {
  const { session } = useSupabaseSession();
  const [notes, setNotes] = useState('');
  const [cues, setCues] = useState('');
  const [summary, setSummary] = useState('');
  const [examDate, setExamDate] = useState('');
  const [days, setDays] = useState('7');
  const [plan, setPlan] = useState<ReturnType<typeof examPlanner> | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!session) return;
    void fetch('/api/students/notes', { headers: { Authorization: `Bearer ${session.access_token}` } })
      .then(async (response) => {
        if (!response.ok) return;
        const body = await response.json() as { notes?: { notes?: string; cues?: string; summary?: string }; examDate?: string | null; studyDays?: number; plan?: ReturnType<typeof examPlanner> };
        if (body.notes) { setNotes(body.notes.notes ?? ''); setCues(body.notes.cues ?? ''); setSummary(body.notes.summary ?? ''); }
        if (body.examDate) setExamDate(body.examDate);
        if (body.studyDays) setDays(String(body.studyDays));
        if (Array.isArray(body.plan)) setPlan(body.plan);
      })
      .catch(() => undefined);
  }, [session]);
  async function save() {
    if (!session) { setError('Sign in to save notes and planner to your account.'); return; }
    try {
      const value = cornellNotes(notes, cues, summary);
      const response = await fetch('/api/students/notes', { method: 'PUT', headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ notes: value, examDate, studyDays: Number(days), plan: examDate ? examPlanner(examDate, Number(days)) : [] }) });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Could not save notes.');
      setNotice('Private notes and planner saved to your account.'); setError('');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not save notes.'); }
  }
  return <section className="card"><span className="eyebrow">FREE · PRIVATE</span><h2>Study Notes + Planner</h2><p className="small muted">Cornell/bullet templates and an exam-date planner for your own documents. No public or shared library.</p><Field id="notes-main" label="Notes" value={notes} onChange={setNotes} rows={8} type="textarea" /><div className="form-row"><Field id="notes-cues" label="Cues / questions" value={cues} onChange={setCues} /><Field id="notes-summary" label="Summary" value={summary} onChange={setSummary} /></div><div className="form-row"><Field id="notes-exam" label="Exam date" value={examDate} onChange={setExamDate} type="date" /><div className="field"><label htmlFor="notes-days">Study days</label><input id="notes-days" type="number" min="1" max="365" value={days} onChange={(event) => setDays(event.target.value)} /></div></div><div className="form-actions"><button className="button button-primary" type="button" onClick={() => { try { setPlan(examDate ? examPlanner(examDate, Number(days)) : null); setError(''); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Check the planner inputs.'); } }} disabled={!examDate}>Build exam planner</button><button className="button button-secondary" type="button" onClick={() => { void save(); }} disabled={!session}>Save to account</button></div>{error ? <div className="notice notice-error">{error}</div> : null}{notice ? <div className="notice notice-success">{notice}</div> : null}{plan ? <div className="table-wrap"><table><thead><tr><th>Day</th><th>Date</th><th>Task</th></tr></thead><tbody>{plan.map((item) => <tr key={item.day}><td>{item.day}</td><td>{item.date}</td><td>{item.task}</td></tr>)}</tbody></table></div> : null}<OutputFormatPicker document={{ slug: 'study-notes', title: 'Study notes', paragraphs: [notes.trim() ? `Notes:\n${notes}` : '', cues.trim() ? `Cues:\n${cues}` : '', summary.trim() ? `Summary:\n${summary}` : '', ...(Array.isArray(plan) ? plan.map((item) => `Day ${item.day} · ${item.date} — ${item.task}`) : [])].filter(Boolean), footer: 'Your own notes; saved only where you choose.' }} /></section>;
}

function aiRevision(unit: string, text: string, topic?: string) {
  return JSON.stringify([unit, text, topic ?? '']);
}

function AiResultBlock({ slug, title, output, footer, children }: { slug: string; title: string; output: string; footer: string; children?: React.ReactNode }) {
  return <div className="research-result">
    <div className="notice notice-primary"><strong>AI output — review before any use.</strong><p className="small">Generated from your own text. Edit, fact-check, and cite; check your school&apos;s or platform&apos;s AI policy.</p></div>
    <div className="document-preview" style={{ whiteSpace: 'pre-wrap' }}>{output}</div>
    {children}
    <OutputFormatPicker document={{ slug, title, paragraphs: output.split(/\n\n+/), footer }} />
  </div>;
}

function AiSummaryTool() {
  const [text, setText] = useState('');
  const [output, setOutput] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState('');
  return <section className="card">
    <span className="eyebrow">AI · 1 CREDIT OR STUDENT/GENERAL PASS</span><h2>AI Summary</h2>
    <p className="small muted">An AI-written summary of a document up to 5,000 words. The free extractive summarizer stays on its own tab; if the AI budget is spent, this tool runs that free version instead of charging you.</p>
    <StudentsUploadPanel onText={(value) => { setText(value.slice(0, 60000)); setOutput(''); }} />
    <Field id="ai-summary-text" label="Source document" value={text} onChange={(value) => { setText(value); setOutput(''); }} rows={10} type="textarea" />
    {fallbackNotice ? <div className="notice notice-success" role="status">{fallbackNotice}</div> : null}
    <div className="form-actions">
      <AiGenerateButton unit="ai-summary" tool="ai-summary" text={text} revision={aiRevision('ai-summary', text)} documentName="AI summary"
        label="Generate AI summary — 1 credit"
        onResult={(value) => { setOutput(value); setFallbackNotice(''); }}
        onBudgetFallback={() => {
          try {
            const result = extractiveSummary(text, 250);
            setOutput(result.summary);
            setFallbackNotice('The monthly AI budget was used up, so the free extractive summary ran instead. Nothing was charged.');
          } catch (caught) { setFallbackNotice(caught instanceof Error ? caught.message : 'The free extractive summary could not run for this text.'); }
        }} />
      <span className="small muted">{countWords(text)} / 5,000 words</span>
    </div>
    {output ? <AiResultBlock slug="ai-summary" title="AI summary" output={output} footer="AI-generated summary — verify against the source." /> : null}
  </section>;
}

function AiFlashcardsTool({ onDeckChange }: { onDeckChange: (deck: FlashcardDeck | null) => void }) {
  const [text, setText] = useState('');
  const [cards, setCards] = useState<Array<{ front: string; back: string }>>([]);
  const [output, setOutput] = useState('');
  const [notice, setNotice] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState('');
  function useDeck() {
    try {
      const deck = makeDeck('AI deck', cards);
      localStorage.setItem('applykit-student-deck', JSON.stringify(deck));
      onDeckChange(deck);
      setNotice('Deck saved locally and loaded into the Flashcards tab.');
    } catch (caught) { setNotice(caught instanceof Error ? caught.message : 'The deck could not be created.'); }
  }
  return <section className="card">
    <span className="eyebrow">AI · 1 CREDIT OR STUDENT/GENERAL PASS</span><h2>AI Flashcards</h2>
    <p className="small muted">AI study cards from a long source (up to 5,000 words). Deterministic decks stay free on the Flashcards tab; a spent AI budget runs the deterministic version here instead.</p>
    <StudentsUploadPanel onText={(value) => { setText(value.slice(0, 60000)); setCards([]); setOutput(''); }} />
    <Field id="ai-flashcards-text" label="Source document" value={text} onChange={(value) => { setText(value); setCards([]); setOutput(''); }} rows={10} type="textarea" />
    {fallbackNotice ? <div className="notice notice-success" role="status">{fallbackNotice}</div> : null}
    <div className="form-actions">
      <AiGenerateButton unit="ai-flashcards" tool="ai-flashcards" text={text} revision={aiRevision('ai-flashcards', text)} documentName="AI flashcards"
        label="Generate AI flashcards — 1 credit"
        onResult={(value) => {
          const parsed = parseAiFlashcards(value);
          if (!parsed.length) { setCards([]); setOutput(value); setNotice('The AI output did not follow the card format — shown as raw text.'); return; }
          setCards(parsed); setOutput(''); setNotice('');
        }}
        onBudgetFallback={() => {
          try {
            const parsed = automaticFlashcards(text);
            setCards(parsed); setOutput('');
            setFallbackNotice('The monthly AI budget was used up, so deterministic flashcards were created instead. Nothing was charged.');
          } catch (caught) { setFallbackNotice(caught instanceof Error ? caught.message : 'Deterministic cards could not be created for this text.'); }
        }} />
      <span className="small muted">{countWords(text)} / 5,000 words</span>
    </div>
    {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
    {cards.length ? <div className="research-result">
      <p><strong>{cards.length} AI flashcards</strong></p>
      <ul className="file-list">{cards.map((card, index) => <li key={`${card.front}-${index}`}><span>{card.front}</span><span>{card.back}</span></li>)}</ul>
      <div className="form-actions"><button className="button button-secondary" type="button" onClick={useDeck}>Use these cards (loads the Flashcards tab)</button></div>
    </div> : null}
    {output ? <AiResultBlock slug="ai-flashcards-raw" title="AI flashcards (raw)" output={output} footer="AI-generated; format the cards before use." /> : null}
  </section>;
}

function AiPracticeTestTool() {
  const [text, setText] = useState('');
  const [questions, setQuestions] = useState<AiPracticeQuestion[]>([]);
  const [raw, setRaw] = useState('');
  const [notice, setNotice] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState('');
  return <section className="card">
    <span className="eyebrow">AI · 1 CREDIT OR STUDENT/GENERAL PASS</span><h2>AI Practice Test</h2>
    <p className="small muted">AI questions from a long source (up to 5,000 words). Every answer should still be checked against the source. Deterministic practice tests stay free on their tab.</p>
    <StudentsUploadPanel onText={(value) => { setText(value.slice(0, 60000)); setQuestions([]); setRaw(''); }} />
    <Field id="ai-practice-text" label="Source document" value={text} onChange={(value) => { setText(value); setQuestions([]); setRaw(''); }} rows={10} type="textarea" />
    {fallbackNotice ? <div className="notice notice-success" role="status">{fallbackNotice}</div> : null}
    <div className="form-actions">
      <AiGenerateButton unit="ai-practice-test" tool="ai-practice-test" text={text} revision={aiRevision('ai-practice-test', text)} documentName="AI practice test"
        label="Generate AI practice test — 1 credit"
        onResult={(value) => {
          const parsed = parseAiPracticeTest(value);
          if (!parsed.length) { setQuestions([]); setRaw(value); setNotice('The AI output did not follow the question format — shown as raw text.'); return; }
          setQuestions(parsed); setRaw(''); setNotice('');
        }}
        onBudgetFallback={() => {
          try {
            const cards = automaticFlashcards(text);
            const deck = makeDeck('AI budget fallback deck', cards);
            const parsed = practiceTestFromDeck(deck).map((question) => ({ kind: 'fb' as const, prompt: question.prompt, answer: question.answer }));
            setQuestions(parsed); setRaw('');
            setFallbackNotice('The monthly AI budget was used up, so a deterministic practice test ran instead. Nothing was charged.');
          } catch (caught) { setFallbackNotice(caught instanceof Error ? caught.message : 'A deterministic practice test could not be built from this text.'); }
        }} />
      <span className="small muted">{countWords(text)} / 5,000 words</span>
    </div>
    {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
    {questions.length ? <div className="research-result">
      <ol>{questions.map((question, index) => <li key={`${question.prompt}-${index}`} style={{ marginBottom: 14 }}>
        <strong>{question.prompt}</strong>
        {question.options ? <div className="form-actions">{question.options.map((option) => <label className="checkbox-row" key={option}><input type="radio" name={`ai-q-${index}`} value={option} readOnly /> {option}</label>)}</div> : null}
        <p className="small muted">Answer: {question.answer}</p>
      </li>)}</ol>
      <OutputFormatPicker document={{ slug: 'ai-practice-test', title: 'AI practice test', paragraphs: questions.map((question) => `${question.prompt}${question.options ? ` — options: ${question.options.join(' / ')}` : ''} — Answer: ${question.answer}`), footer: 'AI-generated practice test — verify every answer against the source.' }} />
    </div> : null}
    {raw ? <AiResultBlock slug="ai-practice-test-raw" title="AI practice test (raw)" output={raw} footer="AI-generated; format the questions before use." /> : null}
  </section>;
}

function AiEssayTool() {
  const [topic, setTopic] = useState('');
  const [notes, setNotes] = useState('');
  const [output, setOutput] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState('');
  return <section className="card">
    <span className="eyebrow">AI · 1 CREDIT OR STUDENT/GENERAL PASS</span><h2>AI Essay Draft</h2>
    <div className="notice notice-warning"><strong>AI-labelled draft — check your school&apos;s AI policy.</strong><p className="small">The draft is labelled AI everywhere it appears. It is a starting point only: edit it, verify facts, add real citations, and follow your institution&apos;s rules. Submitting AI work as your own may breach academic policy.</p></div>
    <StudentsUploadPanel onText={(value) => { setNotes(value.slice(0, 20000)); setOutput(''); }} label="Upload your notes or source material" hint="PDF, DOCX, TXT, MD, or image · read locally · used as the draft's source material" />
    <Field id="ai-essay-topic" label="Essay topic" value={topic} onChange={(value) => { setTopic(value); setOutput(''); }} />
    <Field id="ai-essay-notes" label="Your notes (optional but recommended)" value={notes} onChange={(value) => { setNotes(value); setOutput(''); }} rows={8} type="textarea" />
    {fallbackNotice ? <div className="notice notice-success" role="status">{fallbackNotice}</div> : null}
    <div className="form-actions">
      <AiGenerateButton unit="ai-essay" tool="ai-essay" text={notes} topic={topic} revision={aiRevision('ai-essay', notes, topic)} documentName="AI essay draft"
        label="Draft essay with AI — 1 credit"
        onResult={(value) => { setOutput(value); setFallbackNotice(''); }}
        onBudgetFallback={() => {
          try {
            const outline = buildEssayOutline({ topic: topic || 'Your topic', thesis: notes.trim().split(/[.\n]/)[0]?.slice(0, 200) || 'State your thesis here' });
            setOutput(`AI budget used up — free template outline instead of a charged AI draft:\n\n${outline.sections.map((section) => `${section.heading}: ${section.prompt}`).join('\n')}`);
            setFallbackNotice('The monthly AI budget was used up, so a free template outline ran instead. Nothing was charged.');
          } catch { setFallbackNotice('Add a topic or notes so the free template outline can run.'); }
        }} />
      <span className="small muted">{countWords(notes)} / 2,000 words of notes</span>
    </div>
    {output ? <AiResultBlock slug="ai-essay-draft" title="AI essay draft" output={output} footer="AI-generated draft — edit, verify, and cite before any use." /> : null}
  </section>;
}

function ParaphraserTool() {
  const { session } = useSupabaseSession();
  const [text, setText] = useState('');
  const [preview, setPreview] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const previewWords = countWords(text);
  async function runPreview() {
    setError(''); setNotice('');
    if (!session) { setError('Sign in to use the free 125-word preview.'); return; }
    try {
      const response = await fetch('/api/ai/paraphrase-preview', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim() }),
      });
      const body = await response.json().catch(() => ({})) as { output?: string | null; error?: string; message?: string; fallback?: string };
      if (!response.ok) { setError(body.error ?? body.message ?? 'The preview could not run.'); return; }
      if (body.fallback === 'budget') { setError(body.message ?? 'The monthly AI budget is used up; the preview is paused.'); return; }
      setPreview(typeof body.output === 'string' ? body.output : '');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The preview could not run.');
    }
  }
  return <section className="card">
    <span className="eyebrow">FREE 125-WORD PREVIEW · FULL TEXT AI · 1 CREDIT</span><h2>Paraphraser</h2>
    <p className="small muted">Rephrase your own text while keeping meaning, names, and facts. The free preview covers 125 words for signed-in accounts (5 per hour); the full paraphrase up to 1,000 words is one credit or the Student/General Pass.</p>
    <StudentsUploadPanel onText={(value) => { setText(value.slice(0, 8000)); setPreview(''); setOutput(''); }} />
    <Field id="paraphrase-text" label="Your text" value={text} onChange={(value) => { setText(value); setPreview(''); setOutput(''); }} rows={10} type="textarea" />
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}
    <div className="form-actions">
      <button className="button button-secondary" type="button" onClick={() => { void runPreview(); }} disabled={!text.trim() || previewWords > 125}>Free preview (125 words)</button>
      <AiGenerateButton unit="paraphraser" tool="paraphraser" text={text} revision={aiRevision('paraphraser', text)} documentName="AI paraphrase"
        label="Paraphrase full text — 1 credit"
        onResult={(value) => { setOutput(value); setNotice(''); }}
        onBudgetFallback={() => setNotice('The monthly AI budget was used up, so the full paraphrase did not run. Nothing was charged — try the free 125-word preview later.')} />
      <span className="small muted">{previewWords} / 1,000 words{previewWords > 125 ? ' · free preview unavailable above 125 words' : ''}</span>
    </div>
    {preview ? <div className="research-result"><p><strong>Free preview (125 words max)</strong></p><div className="document-preview" style={{ whiteSpace: 'pre-wrap' }}>{preview}</div></div> : null}
    {output ? <AiResultBlock slug="ai-paraphrase" title="AI paraphrase" output={output} footer="AI paraphrase — check meaning, names, and numbers before use." /> : null}
  </section>;
}

function AdvancedGrammarTool() {
  const [text, setText] = useState('');
  const [corrected, setCorrected] = useState('');
  const [changes, setChanges] = useState<string[]>([]);
  const [fallbackNotice, setFallbackNotice] = useState('');
  return <section className="card">
    <span className="eyebrow">AI · 1 CREDIT OR PASS</span><h2>Advanced Grammar Rewrite</h2>
    <p className="small muted">A full AI grammar and wording rewrite up to 2,000 words, keeping your meaning and voice. The free heuristic checker stays on its tab; a spent AI budget runs that here instead of charging.</p>
    <StudentsUploadPanel onText={(value) => { setText(value.slice(0, 20000)); setCorrected(''); setChanges([]); }} />
    <Field id="ai-grammar-text" label="Your document" value={text} onChange={(value) => { setText(value); setCorrected(''); setChanges([]); }} rows={10} type="textarea" />
    {fallbackNotice ? <div className="notice notice-success" role="status">{fallbackNotice}</div> : null}
    <div className="form-actions">
      <AiGenerateButton unit="advanced-grammar" tool="advanced-grammar" text={text} revision={aiRevision('advanced-grammar', text)} documentName="AI grammar rewrite"
        label="Rewrite with AI — 1 credit"
        onResult={(value) => { const parsed = parseAiGrammarRewrite(value); setCorrected(parsed.corrected); setChanges(parsed.changes); setFallbackNotice(''); }}
        onBudgetFallback={() => {
          try {
            const result = basicGrammarCheck(text);
            setCorrected(''); setChanges(result.issues.slice(0, 12).map((issue) => `- ${issue.type}: ${issue.message}`));
            setFallbackNotice('The monthly AI budget was used up, so the free heuristic grammar check ran instead. Nothing was charged.');
          } catch { setFallbackNotice('The free heuristic check could not run for this text.'); }
        }} />
      <span className="small muted">{countWords(text)} / 2,000 words</span>
    </div>
    {corrected ? <AiResultBlock slug="ai-grammar-rewrite" title="AI grammar rewrite" output={corrected} footer="AI rewrite — compare against your original before use.">
      {changes.length ? <ul className="file-list">{changes.map((change, index) => <li key={`${change}-${index}`}><span>{change.replace(/^- /, '')}</span></li>)}</ul> : null}
    </AiResultBlock> : null}
    {!corrected && changes.length ? <div className="research-result"><p><strong>Free heuristic flags</strong></p><ul className="file-list">{changes.map((change, index) => <li key={`${change}-${index}`}><span>{change.replace(/^- /, '')}</span></li>)}</ul></div> : null}
  </section>;
}

function PlagiarismReportTool() {
  return <section className="card">
    <span className="eyebrow">AI · 1 CREDIT OR STUDENT/GENERAL PASS</span><h2>Full Web-Similarity Report</h2>
    <div className="notice notice-warning"><strong>Not available yet.</strong><p className="small">The full report needs a web-similarity provider that is not connected yet, so it cannot run and nothing can be charged. It is clearly labelled and never produced a similarity percentage or AI-detection claim. The free in-browser duplicate/citation preview stays on its own tab.</p></div>
    <p className="small">When the provider is connected, the report will: run verbatim quoted-phrase web checks, synthesize plain-language findings with an AI review, and stay clearly labelled &ldquo;not Turnitin-equivalent&rdquo;. It will never estimate similarity percentages or invent matches.</p>
  </section>;
}

function AiTools({ onDeckChange }: { onDeckChange: (deck: FlashcardDeck | null) => void }) {
  return <div>
    <div className="notice notice-primary"><strong>Optional paid AI tools</strong><p className="small">AI features are optional upgrades: each generation costs 1 credit or is included with an in-scope Pass, is account-gated, cached, rate-limited, and capped by the platform&apos;s monthly AI budget. When the budget is spent, the free deterministic version runs instead — you are never hard-blocked. Every AI output is labelled and needs your review.</p></div>
    <div style={{ marginTop: 18 }}>
      <AiSummaryTool />
      <AiFlashcardsTool onDeckChange={onDeckChange} />
      <AiPracticeTestTool />
      <AiEssayTool />
      <ParaphraserTool />
      <AdvancedGrammarTool />
      <PlagiarismReportTool />
    </div>
    <section className="card" style={{ marginTop: 18 }}><h2>Translate &amp; Text</h2><p className="small">Use the <Link href="/translate">unified Translate &amp; Text hub</Link> for text, document, and image translation.</p></section>
  </div>;
}

export function StudentsHub() {
  const [tab, setTab] = useState<HubTab>('grammar');
  const [deck, setDeck] = useState<FlashcardDeck | null>(null);
  return <div><div className="notice notice-primary"><strong>Students Hub</strong><p className="small">Free deterministic study tools first; optional AI upgrades where you want them (clearly labelled, 1 credit or an in-scope Pass, never required). Your documents stay private.</p></div><div className="tool-tabs">{tabs.map((item) => <button key={item.id} type="button" className={`button button-small ${tab === item.id ? 'button-primary' : 'button-secondary'}`} onClick={() => setTab(item.id)}>{item.label}</button>)}</div><div style={{ marginTop: 18 }}>
    {tab === 'grammar' ? <GrammarTool /> : null}
    {tab === 'citations' ? <CitationTool /> : null}
    {tab === 'summary' ? <SummaryTool /> : null}
    {tab === 'outline' ? <OutlineTool /> : null}
    {tab === 'plagiarism' ? <PlagiarismTool /> : null}
    {tab === 'flashcards' ? <FlashcardsTool onDeckChange={setDeck} /> : null}
    {tab === 'practice' ? <PracticeTool deck={deck} /> : null}
    {tab === 'notes' ? <NotesTool /> : null}
    {tab === 'ai' ? <AiTools onDeckChange={setDeck} /> : null}
  </div></div>;
}
