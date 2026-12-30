'use client';

import { useEffect, useState } from 'react';
import { downloadBlob } from '@/lib/image';
import {
  analyzeKeywordBatch,
  generateSellerKeywordIdeas,
  parseKeywordList,
  sellerKeywordBatchToCsv,
  sellerKeywordIdeasToCsv,
  type SellerKeywordBatchRow,
  type SellerKeywordIdea,
} from '@/lib/niche-keywords';

type SellerKeywordStudioProps = {
  initialKeyword?: string;
  themes: string;
  onThemesChange: (value: string) => void;
};

function csvDownload(contents: string, filename: string) {
  downloadBlob(new Blob([contents], { type: 'text/csv;charset=utf-8' }), filename);
}

/** Local keyword ideation and bulk analysis. No market-data provider is called. */
export function SellerKeywordStudio({ initialKeyword, themes, onThemesChange }: SellerKeywordStudioProps) {
  const [seed, setSeed] = useState(initialKeyword?.trim() || 'fashion');
  const [ideas, setIdeas] = useState<SellerKeywordIdea[]>([]);
  const [bulkInput, setBulkInput] = useState('');
  const [rows, setRows] = useState<SellerKeywordBatchRow[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (initialKeyword !== undefined) {
      setSeed(initialKeyword);
      setIdeas([]);
    }
  }, [initialKeyword]);

  useEffect(() => {
    setIdeas([]);
    setRows([]);
  }, [themes]);

  function generateIdeas() {
    setError(''); setNotice('');
    try {
      const next = generateSellerKeywordIdeas(seed, themes);
      setIdeas(next);
      setNotice(`Generated ${next.length} editorial keyword ideas locally. They are writing prompts, not live search suggestions.`);
    } catch (caught) {
      setIdeas([]);
      setError(caught instanceof Error ? caught.message : 'The keyword ideas could not be generated.');
    }
  }

  function analyzeBulk() {
    setError(''); setNotice('');
    try {
      const keywords = parseKeywordList(bulkInput);
      const next = analyzeKeywordBatch(keywords, themes);
      setRows(next);
      setNotice(`Analyzed ${next.length} keyword${next.length === 1 ? '' : 's'} locally. Intent labels are wording hints${themes.trim() ? '; theme coverage uses your themes' : '; add themes for coverage scores'}.`);
    } catch (caught) {
      setRows([]);
      setError(caught instanceof Error ? caught.message : 'The keyword list could not be analyzed.');
    }
  }

  function exportIdeas() {
    if (!ideas.length) return;
    csvDownload(sellerKeywordIdeasToCsv(ideas), 'applykit-keyword-ideas.csv');
    setNotice('Exported editorial keyword ideas with their heuristic source labels.');
  }

  function exportRows() {
    if (!rows.length) return;
    csvDownload(sellerKeywordBatchToCsv(rows), 'applykit-keyword-analysis.csv');
    setNotice('Exported the local keyword analysis with its methodology labels.');
  }

  return <div className="keyword-studio">
    <div className="notice notice-primary"><strong>Local keyword workspace</strong><p className="small">Idea templates and intent labels are editorial heuristics. No search volumes, CPCs, keyword difficulty scores, or live competitor data are generated.</p></div>
    {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
    {notice ? <div className="notice notice-success" role="status">{notice}</div> : null}

    <section className="card keyword-studio-card">
      <div className="section-heading"><div><span className="eyebrow">EDITORIAL IDEATION</span><h2>Keyword idea studio</h2></div><span className="pill">Writing prompts</span></div>
      <p className="small muted">Generate related, long-tail, question, and comparison prompts from your seed and themes. Review them as ideas, not as evidence of demand.</p>
      <div className="grid-2">
        <div className="field"><label htmlFor="keyword-idea-seed">Seed keyword</label><input id="keyword-idea-seed" value={seed} maxLength={80} onChange={(event) => { setSeed(event.target.value); setIdeas([]); }} placeholder="cotton tote" /></div>
        <div className="field"><label htmlFor="keyword-idea-themes">Themes / modifiers</label><textarea id="keyword-idea-themes" rows={3} value={themes} maxLength={1000} onChange={(event) => onThemesChange(event.target.value)} placeholder="organic cotton, adjustable straps, zip pocket" /></div>
      </div>
      <div className="form-actions"><button type="button" className="button button-primary" onClick={generateIdeas} disabled={!seed.trim()}>Generate keyword ideas</button></div>
      {ideas.length ? <div className="keyword-idea-results">
        <div className="research-metrics"><div className="research-metric"><span>Editorial ideas</span><strong>{ideas.length}</strong></div><div className="research-metric"><span>Live metrics</span><strong>None</strong></div></div>
        <div className="table-wrap"><table><thead><tr><th>Keyword prompt</th><th>Category</th><th>Wording intent hint</th></tr></thead><tbody>{ideas.map((idea) => <tr key={idea.keyword}><td>{idea.keyword}</td><td>{idea.category}</td><td>{idea.intentHint}</td></tr>)}</tbody></table></div>
        <div className="form-actions"><button type="button" className="button button-secondary" onClick={exportIdeas}>Export ideas CSV</button></div>
      </div> : null}
    </section>

    <section className="card keyword-studio-card">
      <div className="section-heading"><div><span className="eyebrow">BULK WORKFLOW</span><h2>Bulk keyword analysis</h2></div><span className="pill">Up to 100</span></div>
      <p className="small muted">Paste one keyword per line, a comma-separated list, or CSV with keywords in the first column. Other CSV columns are not imported as metrics. Theme coverage is calculated only when themes are provided.</p>
      <div className="field"><label htmlFor="keyword-bulk-input">Keyword list</label><textarea id="keyword-bulk-input" rows={6} value={bulkInput} maxLength={20000} onChange={(event) => { setBulkInput(event.target.value); setRows([]); }} placeholder={'cotton tote\nlinen apron\nbuy cotton tote'} /></div>
      <div className="form-actions"><button type="button" className="button button-primary" onClick={analyzeBulk} disabled={!bulkInput.trim()}>Analyze keyword list</button><button type="button" className="button button-secondary" onClick={exportRows} disabled={!rows.length}>Export analysis CSV</button></div>
      {rows.length ? <div className="table-wrap"><table><thead><tr><th>Keyword</th><th>Words</th><th>Theme coverage</th><th>Wording intent hint</th><th>Missing themes</th></tr></thead><tbody>{rows.map((row) => <tr key={row.keyword}><td>{row.keyword}</td><td>{row.wordCount}</td><td>{row.themeCoverage === null ? 'Add themes' : `${row.themeCoverage}%`}</td><td>{row.intentHint}</td><td>{row.missingTerms.join(', ') || 'None'}</td></tr>)}</tbody></table></div> : null}
    </section>
  </div>;
}
