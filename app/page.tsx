import Link from 'next/link';

const suites = [
  {
    title: 'Job Hunt',
    text: 'Create a CV, cover letter, and application documents from one saved profile.',
    href: '/cv-maker',
    action: 'Start a CV',
    tone: 'violet',
  },
  {
    title: 'Passport Photo',
    text: 'A worldwide requirements catalog. Unverified categories remain disabled rather than guessed.',
    href: '/passport-photo-maker',
    action: 'Check requirements',
    tone: 'blue',
  },
  {
    title: 'PDF Suite',
    text: 'Turn images into PDFs, merge files, extract pages, and rewrite PDFs locally.',
    href: '/image-to-pdf',
    action: 'Open PDF tools',
    tone: 'green',
  },
  {
    title: 'Image Suite',
    text: 'Convert, resize, and compress images without uploading them to a server.',
    href: '/image/converter',
    action: 'Open image tools',
    tone: 'orange',
  },
];

export default function HomePage() {
  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <span className="eyebrow">Your documents. Your browser.</span>
            <h1>CV Maker, Passport Photo Maker &amp; PDF Tools</h1>
            <p className="hero-copy">
              ApplyKit brings useful document tools into one place, with browser-local processing and strict safeguards for official photo requirements.
            </p>
            <div className="hero-actions">
              <Link className="button button-primary" href="/cv-maker">Build my CV</Link>
              <Link className="button button-secondary" href="/image-to-pdf">Create a PDF</Link>
            </div>
            <div className="local-note"><span className="status-dot" /> Local-first tools · no file upload for processing</div>
          </div>
          <div className="hero-card" aria-label="ApplyKit feature summary">
            <div className="hero-card-top"><span>ONE PLATFORM</span><span className="pill">MVP</span></div>
            <div className="mini-document">
              <div className="mini-document-line wide" />
              <div className="mini-document-line" />
              <div className="mini-document-line short" />
              <div className="mini-document-block" />
            </div>
            <div className="hero-card-bottom">
              <span>Profile → documents</span>
              <span>Private by design</span>
            </div>
          </div>
        </div>
      </section>

      <section className="container section-shell">
        <div className="section-heading">
          <div>
            <span className="eyebrow">TOOL SUITES</span>
            <h2>Everything for your next application</h2>
          </div>
          <p>Start with a tool below. More Phase 1 and Phase 2 utilities are planned in the build specification.</p>
        </div>
        <div className="suite-grid">
          {suites.map((suite) => (
            <article className={`suite-card tone-${suite.tone}`} key={suite.title}>
              <span className="suite-kicker">{suite.title}</span>
              <h3>{suite.title === 'Job Hunt' ? 'CV & cover letters' : suite.title}</h3>
              <p>{suite.text}</p>
              <Link href={suite.href}>{suite.action}<span aria-hidden="true"> →</span></Link>
            </article>
          ))}
        </div>
      </section>

      <section className="container section-shell">
        <div className="info-banner">
          <div>
            <span className="eyebrow">PHOTO COMPLIANCE</span>
            <h2>Worldwide coverage without guessing</h2>
            <p>The country selector includes the full ISO country reference. A category becomes crop-enabled only after official-source verification and explicit launch approval.</p>
          </div>
          <Link className="button button-secondary" href="/passport-photo-maker">View catalog status</Link>
        </div>
      </section>
    </>
  );
}
