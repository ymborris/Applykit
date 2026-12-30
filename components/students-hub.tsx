'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PaidExportButton } from '@/components/paid-export-button';
import { downloadBlob } from '@/lib/image';
import { createFlashcardDeckPdf } from '@/lib/students-pdf';
import {
  automaticFlashcards,
  basicGrammarCheck,
  buildEssayOutline,
  citationBibTeX,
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
  return <section className="card"><span className="eyebrow">FREE · UP TO 2,000 WORDS</span><h2>Basic Grammar Checker</h2><p className="small muted">Heuristic spelling, punctuation, capitalisation, repeated-word, common-pattern, passive-voice, and readability flags. Not human proofreading.</p><Field id="grammar-text" label="Your text" value={text} onChange={(value) => { setText(value); setResult(null); }} rows={12} type="textarea" />{error ? <div className="notice notice-error">{error}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={() => { try { setResult(basicGrammarCheck(text)); setError(''); } catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Check the text.'); } }} disabled={!text.trim()}>Check grammar free</button><span className="small muted">{wordCount(text)} / 2,000 words</span></div>{result ? <div className="research-result"><p><strong>{result.wordCount} words · {result.issues.length} review flag{result.issues.length === 1 ? '' : 's'}</strong></p>{result.issues.length ? <ul className="file-list">{result.issues.map((issue, index) => <li key={`${issue.type}-${index}`}><span><strong>{issue.type}</strong> · {issue.message}</span><span>{issue.suggestion}</span></li>)}</ul> : <div className="notice notice-success">No heuristic issues found. Review the text yourself.</div>}<p className="small muted">{result.label}</p></div> : null}</section>;
}

function CitationTool() {
  const [style, setStyle] = useState<CitationStyle>('APA');
  const [form, setForm] = useState({ authors: '', title: '', year: '', source: '', url: '', accessedAt: '' });
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const input = { ...form, style };
  function generate() { try { setOutput(formatCitation(input)); setError(''); } catch (caught) { setOutput(''); setError(caught instanceof Error ? caught.message : 'Check the citation fields.'); } }
  function download(contents: string, filename: string, type: string) { downloadBlob(new Blob([contents], { type }), filename); }
  return <section className="card"><span className="eyebrow">FREE · USER-PROVIDED SOURCE</span><h2>Citation Generator</h2><p className="small muted">APA, MLA, Chicago, or Harvard. Review every field before using a citation.</p><div className="field"><label htmlFor="citation-style">Style</label><select id="citation-style" value={style} onChange={(event) => { setStyle(event.target.value as CitationStyle); setOutput(''); }}><option>APA</option><option>MLA</option><option>Chicago</option><option>Harvard</option></select></div><div className="form-row"><Field id="citation-authors" label="Authors" value={form.authors} onChange={(value) => setForm({ ...form, authors: value })} /><Field id="citation-title" label="Title" value={form.title} onChange={(value) => setForm({ ...form, title: value })} /></div><div className="form-row"><Field id="citation-year" label="Year" value={form.year} onChange={(value) => setForm({ ...form, year: value })} /><Field id="citation-source" label="Source / publication" value={form.source} onChange={(value) => setForm({ ...form, source: value })} /></div><Field id="citation-url" label="URL (optional)" value={form.url} onChange={(value) => setForm({ ...form, url: value })} /><Field id="citation-accessed" label="Accessed date (optional)" value={form.accessedAt} onChange={(value) => setForm({ ...form, accessedAt: value })} type="date" />{error ? <div className="notice notice-error">{error}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={generate}>Generate citation</button>{output ? <><button className="button button-secondary" type="button" onClick={() => download(output, 'applykit-citation.txt', 'text/plain')}>Download .txt</button><button className="button button-secondary" type="button" onClick={() => { try { download(citationBibTeX(input), 'applykit-citation.bib', 'application/x-bibtex'); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not create BibTeX.'); } }}>Download BibTeX</button></> : null}</div>{output ? <div className="document-preview" style={{ marginTop: 16 }}>{output}</div> : null}</section>;
}

function SummaryTool() {
  const [text, setText] = useState('');
  const [length, setLength] = useState('250');
  const [result, setResult] = useState<ReturnType<typeof extractiveSummary> | null>(null);
  const [error, setError] = useState('');
  return <section className="card"><span className="eyebrow">FREE · EXTRACTIVE</span><h2>Basic Extractive Summarizer</h2><p className="small muted">Selects existing sentences using deterministic word-frequency scoring. Source limit: 1,200 words. No AI-written summary.</p><Field id="summary-text" label="Source document" value={text} onChange={(value) => { setText(value); setResult(null); }} rows={12} type="textarea" /><div className="field"><label htmlFor="summary-length">Maximum summary words</label><input id="summary-length" type="number" min="20" max="1200" value={length} onChange={(event) => setLength(event.target.value)} /></div>{error ? <div className="notice notice-error">{error}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={() => { try { setResult(extractiveSummary(text, Number(length))); setError(''); } catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Could not summarize.'); } }} disabled={!text.trim()}>Create free summary</button><span className="small muted">{wordCount(text)} / 1,200 source words</span></div>{result ? <div className="research-result"><p><strong>{result.summaryWordCount} summary words</strong> from {result.sourceWordCount} source words</p><div className="document-preview">{result.summary}</div><p className="small muted">{result.label}</p></div> : null}</section>;
}

function OutlineTool() {
  const [topic, setTopic] = useState('');
  const [thesis, setThesis] = useState('');
  const [count, setCount] = useState('5');
  const [result, setResult] = useState<ReturnType<typeof buildEssayOutline> | null>(null);
  const [error, setError] = useState('');
  return <section className="card"><span className="eyebrow">FREE · NO AI</span><h2>Essay Outline Builder</h2><p className="small muted">Template paragraphs only; no essay writing or homework solution.</p><Field id="outline-topic" label="Topic" value={topic} onChange={setTopic} /><Field id="outline-thesis" label="Thesis statement" value={thesis} onChange={setThesis} rows={3} type="textarea" /><div className="field"><label htmlFor="outline-count">Paragraph count</label><input id="outline-count" type="number" min="3" max="12" value={count} onChange={(event) => setCount(event.target.value)} /></div>{error ? <div className="notice notice-error">{error}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={() => { try { setResult(buildEssayOutline({ topic, thesis, paragraphCount: Number(count) })); setError(''); } catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Check the outline inputs.'); } }} disabled={!topic.trim() || !thesis.trim()}>Build outline</button></div>{result ? <div className="research-result"><h3>{result.topic}</h3><p><strong>Thesis:</strong> {result.thesis}</p><ol>{result.sections.map((section) => <li key={section.heading}><strong>{section.heading}</strong><p className="small">{section.prompt}</p></li>)}</ol><p className="small muted">{result.label}</p></div> : null}</section>;
}

function PlagiarismTool() {
  const [text, setText] = useState('');
  const [result, setResult] = useState<ReturnType<typeof plagiarismPreview> | null>(null);
  const [error, setError] = useState('');
  return <section className="card"><span className="eyebrow">FREE · QUICK PREVIEW</span><h2>Plagiarism Preview</h2><div className="notice notice-warning"><strong>Quick preview — not a full report.</strong><p className="small">Web similarity — not Turnitin-equivalent; paraphrased ideas may not be detected. No AI-detector claim or similarity percentage.</p></div><Field id="plagiarism-text" label="Own document text" value={text} onChange={(value) => { setText(value); setResult(null); }} rows={12} type="textarea" />{error ? <div className="notice notice-error">{error}</div> : null}<div className="form-actions"><button className="button button-primary" type="button" onClick={() => { try { setResult(plagiarismPreview(text)); setError(''); } catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Check the document.'); } }} disabled={!text.trim()}>Run quick preview</button></div>{result ? <div className="research-result"><h3>Duplicate sentences</h3><p className="small">{result.duplicateSentences.length ? result.duplicateSentences.join('\n') : 'None detected within this draft.'}</p><h3>Possible missing citations</h3><p className="small">{result.missingCitationFlags.length ? result.missingCitationFlags.join('\n') : 'No flags from this basic check.'}</p><p className="small muted">{result.label}</p></div> : null}</section>;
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
  return <section className="card"><span className="eyebrow">FREE · PRIVATE DECKS</span><h2>Flashcards Studio</h2><p className="small muted">Manual decks, CSV/paste import, deterministic definition and cloze cards, flip/match/learn-style review, and simple spaced repetition on your own decks. No URL scraping or public library.</p><Field id="deck-name" label="Deck name" value={name} onChange={setName} /><Field id="deck-import" label="Cards: front, back (CSV) or front | back; auto mode accepts term: definition" value={importText} onChange={setImportText} rows={8} type="textarea" /><div className="form-actions"><button className="button button-primary" type="button" onClick={() => create(false)}>Create manual deck</button><button className="button button-secondary" type="button" onClick={() => create(true)}>Create deterministic auto-cards</button>{deck ? <><button className="button button-secondary" type="button" onClick={() => { void save(); }} disabled={!session}>Save to account</button><PaidExportButton tool="flashcard-pdf" confirmBeforeCharge revision={JSON.stringify(deck)} label="Download printable deck PDF — 1 credit" documentName="printable flashcard deck" getOutput={async () => ({ blob: await createFlashcardDeckPdf(deck), filename: 'applykit-flashcards.pdf' })} /></> : null}</div>{error ? <div className="notice notice-error">{error}</div> : null}{notice ? <div className="notice notice-success">{notice}</div> : null}{card ? <div className="research-result"><p className="small muted">Card {index + 1} of {deck?.cards.length} · box {card.box}</p><div className="document-preview" style={{ minHeight: 140 }}><strong>Front</strong><p>{card.front}</p>{flipped ? <><hr /><strong>Back</strong><p>{card.back}</p></> : null}</div><div className="form-actions"><button className="button button-secondary" type="button" onClick={() => setFlipped((value) => !value)}>{flipped ? 'Hide answer' : 'Flip card'}</button>{flipped ? <><button className="button button-secondary" type="button" onClick={() => rate('again')}>Again</button><button className="button button-primary" type="button" onClick={() => rate('good')}>Good</button><button className="button button-secondary" type="button" onClick={() => rate('easy')}>Easy</button></> : null}</div></div> : null}</section>;
}

function PracticeTool({ deck }: { deck: FlashcardDeck | null }) {
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [error, setError] = useState('');
  useEffect(() => setQuestions([]), [deck]);
  function createTest() {
    if (!deck) return;
    try { setQuestions(practiceTestFromDeck(deck)); setError(''); }
    catch (caught) { setQuestions([]); setError(caught instanceof Error ? caught.message : 'Could not create the test.'); }
  }
  return <section className="card">
    <span className="eyebrow">FREE · DETERMINISTIC</span><h2>Practice Test from Deck</h2>
    <p className="small muted">Creates multiple-choice, true/false, and fill-blank questions from your own deck. No URL scraping.</p>
    {!deck ? <div className="notice">Create a flashcard deck first.</div> : <>
      <div className="form-actions"><button className="button button-primary" type="button" onClick={createTest}>Create practice test</button></div>
      {error ? <div className="notice notice-error">{error}</div> : null}
      {questions.length ? <ol>{questions.map((question) => <li key={question.id} style={{ marginBottom: 16 }}>
        <strong>{question.prompt}</strong>
        {question.options ? <div className="form-actions">{question.options.map((option) => <label className="checkbox-row" key={option}><input type="radio" name={question.id} value={option} /> {option}</label>)}</div> : null}
        <p className="small muted">Answer: {question.answer}</p>
      </li>)}</ol> : null}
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
  return <section className="card"><span className="eyebrow">FREE · PRIVATE</span><h2>Study Notes + Planner</h2><p className="small muted">Cornell/bullet templates and an exam-date planner for your own documents. No public or shared library.</p><Field id="notes-main" label="Notes" value={notes} onChange={setNotes} rows={8} type="textarea" /><div className="form-row"><Field id="notes-cues" label="Cues / questions" value={cues} onChange={setCues} /><Field id="notes-summary" label="Summary" value={summary} onChange={setSummary} /></div><div className="form-row"><Field id="notes-exam" label="Exam date" value={examDate} onChange={setExamDate} type="date" /><div className="field"><label htmlFor="notes-days">Study days</label><input id="notes-days" type="number" min="1" max="365" value={days} onChange={(event) => setDays(event.target.value)} /></div></div><div className="form-actions"><button className="button button-primary" type="button" onClick={() => { try { setPlan(examDate ? examPlanner(examDate, Number(days)) : null); setError(''); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Check the planner inputs.'); } }} disabled={!examDate}>Build exam planner</button><button className="button button-secondary" type="button" onClick={() => { void save(); }} disabled={!session}>Save to account</button></div>{error ? <div className="notice notice-error">{error}</div> : null}{notice ? <div className="notice notice-success">{notice}</div> : null}{plan ? <div className="table-wrap"><table><thead><tr><th>Day</th><th>Date</th><th>Task</th></tr></thead><tbody>{plan.map((item) => <tr key={item.day}><td>{item.day}</td><td>{item.date}</td><td>{item.task}</td></tr>)}</tbody></table></div> : null}</section>;
}

const aiCards = [
  { tool: 'ai-essay', title: 'AI Essay Writer', badge: 'AI', text: 'AI-generated draft — edit, fact-check, cite sources, check your school\'s AI policy. Generation requires confirmation and an account.' },
  { tool: 'plagiarism-report', title: 'Full Plagiarism Report', badge: 'PROVIDER', text: 'Web similarity — not Turnitin-equivalent; paraphrased ideas may not be detected. AI-detector note excluded.' },
  { tool: 'advanced-grammar', title: 'Advanced Grammar', badge: 'AI', text: 'Full rewrites and corrected DOCX/PDF export remain locked until the provider spike passes.' },
  { tool: 'ai-summary', title: 'AI Summary of document', badge: 'AI', text: 'Long-source AI summary remains locked; the deterministic extractive summarizer stays free.' },
  { tool: 'ai-flashcards', title: 'AI Flashcards / AI Practice Test', badge: 'AI', text: 'Long-source generation remains locked; deterministic decks and practice tests stay free.' },
  { tool: 'paraphraser', title: 'Paraphraser (Phase 2)', badge: 'PHASE 2', text: 'Free preview is limited to 125 words; full paraphrase is account-gated, rate-limited, and locked pending its spike.' },
];

function AiTools() {
  return <div><div className="notice notice-warning"><strong>AI generation is paused / locked</strong><p className="small">Every provider unit requires a passed cost spike, a server-side margin tariff, and the monthly AI budget kill-switch. Free tools continue to work. Guest generation is blocked.</p></div><div className="grid-2" style={{ marginTop: 18 }}>{aiCards.map((card) => <section className="card" key={card.tool}><span className="pill">{card.badge}</span><h2 style={{ marginTop: 12 }}>{card.title}</h2><p className="small">{card.text}</p><button className="button button-secondary" type="button" disabled>Locked until spike + margin approval</button></section>)}</div><section className="card" style={{ marginTop: 18 }}><h2>Translate PDF</h2><p className="small">Full translation remains locked. Use the <Link href="/pdf/translate">page-one source-text preview</Link>; full Translate will never cost less than 2 credits per 10-page block.</p></section></div>;
}

export function StudentsHub() {
  const [tab, setTab] = useState<HubTab>('grammar');
  const [deck, setDeck] = useState<FlashcardDeck | null>(null);
  return <div><div className="notice notice-primary"><strong>Students Hub</strong><p className="small">Free deterministic study tools first. Paid provider/AI units are locked until measured-cost spikes and margin approval. Your documents stay private.</p></div><div className="tool-tabs">{tabs.map((item) => <button key={item.id} type="button" className={`button button-small ${tab === item.id ? 'button-primary' : 'button-secondary'}`} onClick={() => setTab(item.id)}>{item.label}</button>)}</div><div style={{ marginTop: 18 }}>
    {tab === 'grammar' ? <GrammarTool /> : null}
    {tab === 'citations' ? <CitationTool /> : null}
    {tab === 'summary' ? <SummaryTool /> : null}
    {tab === 'outline' ? <OutlineTool /> : null}
    {tab === 'plagiarism' ? <PlagiarismTool /> : null}
    {tab === 'flashcards' ? <FlashcardsTool onDeckChange={setDeck} /> : null}
    {tab === 'practice' ? <PracticeTool deck={deck} /> : null}
    {tab === 'notes' ? <NotesTool /> : null}
    {tab === 'ai' ? <AiTools /> : null}
  </div></div>;
}
