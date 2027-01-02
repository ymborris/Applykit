'use client';

import { useEffect, useState } from 'react';
import { analyzeAtsMatch, type AtsMatch } from '@/lib/ats';
import { downloadBlob } from '@/lib/image';
import { emptyProfile, profileToText, type Profile } from '@/lib/profile';

const storageKey = 'applykit-profile-v1';

export function AtsChecker() {
  const [jobText, setJobText] = useState('');
  const [cvText, setCvText] = useState('');
  const [result, setResult] = useState<AtsMatch | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const profile = { ...emptyProfile, ...JSON.parse(saved) } as Profile;
        setCvText((current) => current || profileToText(profile, 'cv'));
      }
    } catch {
      setError('The saved profile could not be loaded. Paste your CV text instead.');
    }
  }, []);

  function analyze() {
    setError('');
    if (!jobText.trim() || !cvText.trim()) {
      setError('Enter both a job advertisement and CV text.');
      setResult(null);
      return;
    }
    setResult(analyzeAtsMatch(cvText, jobText));
  }

  function downloadReport() {
    if (!result) return;
    const report = [
      'ApplyKit ATS keyword review',
      '',
      `Keyword overlap: ${result.score}%`,
      `CV words: ${result.cvWordCount}; job advertisement words: ${result.jobWordCount}`,
      '',
      `Matched terms: ${result.matchedTerms.join(', ') || 'None'}`,
      `Terms to review: ${result.missingTerms.join(', ') || 'None'}`,
      '',
      'This is a local keyword-overlap heuristic, not an ATS result or a guarantee of interview selection.',
    ].join('\n');
    downloadBlob(new Blob([report], { type: 'text/plain' }), 'applykit-ats-review.txt');
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>1. Add the job advertisement</h2>
        <p className="small">Paste the text from the job posting. It stays in your browser.</p>
        <div className="field"><label htmlFor="ats-job">Job advertisement</label><textarea id="ats-job" value={jobText} onChange={(event) => { setJobText(event.target.value); setResult(null); }} placeholder="Paste the role responsibilities, requirements, and skills…" rows={12} /></div>
        <h2>2. Add your CV</h2>
        <p className="small">Your saved ApplyKit profile is loaded when available; you can edit the text here.</p>
        <div className="field"><label htmlFor="ats-cv">CV text</label><textarea id="ats-cv" value={cvText} onChange={(event) => { setCvText(event.target.value); setResult(null); }} placeholder="Paste your CV or use the saved profile text…" rows={12} /></div>
        {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
        <div className="form-actions"><button className="button button-primary" type="button" onClick={analyze}>Analyze keyword overlap</button></div>
      </section>
      <section className="card">
        <h2>Keyword review</h2>
        {!result ? <p className="small muted">Your explainable keyword-overlap report will appear here.</p> : <>
          <div className="stat"><span>Keyword overlap</span><strong>{result.score}%</strong></div>
          <p className="small muted">{result.cvWordCount} CV words · {result.jobWordCount} job-ad words</p>
          <h3>Matched terms</h3>
          <p className="small">{result.matchedTerms.length ? result.matchedTerms.join(', ') : 'No meaningful job terms matched.'}</p>
          <h3>Terms to review</h3>
          <p className="small">{result.missingTerms.length ? result.missingTerms.join(', ') : 'No missing terms detected.'}</p>
          <button className="button button-secondary button-small" type="button" onClick={downloadReport}>Download report</button>
        </>}
        <div className="notice notice-primary" style={{ marginTop: 16 }}><strong>Not an ATS verdict</strong><p className="small">This is a deterministic keyword-overlap heuristic. It does not use AI, send data to a server, or guarantee interview selection.</p></div>
      </section>
    </div>
  );
}
