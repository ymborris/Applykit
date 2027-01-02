import Link from 'next/link';
import { Icon, type IconName } from '@/components/icons';
import { FreeToolsCatalog } from '@/components/free-tools-catalog';

const suites: Array<{ title: string; text: string; href: string; action: string; tone: string; icon: IconName }> = [
  { title: 'Job Seekers Hub', text: 'Create a CV and cover letter, check ATS keywords, track applications, and review your job-search documents.', href: '/job-seekers', action: 'Explore job seeker tools', tone: 'violet', icon: 'cv' },
  { title: 'Passport Photo', text: 'A worldwide requirements catalog. Unverified categories remain disabled rather than guessed.', href: '/passport-photo-maker', action: 'Check requirements', tone: 'blue', icon: 'passport' },
  { title: 'PDF Suite', text: 'Create, edit, merge, split, organize, rotate, watermark, redact, OCR, protect, and visibly sign PDFs locally.', href: '/image-to-pdf', action: 'Open PDF tools', tone: 'green', icon: 'pdf' },
  { title: 'Image Suite', text: 'Convert, resize, crop, rotate, and compress images locally. Manual solid-color background removal and uniform-border auto-crop are available.', href: '/image/converter', action: 'Open image tools', tone: 'orange', icon: 'image' },
  { title: 'Seller Studio', text: 'Build exact-size listing packs and user-owned mockup scenes without stock media or AI listing copy.', href: '/seller/studio', action: 'Open Seller Studio', tone: 'green', icon: 'seller' },
  { title: 'Students Hub', text: 'Free grammar, citation, summarization, flashcard, practice, notes, and planning tools with private account saves.', href: '/students', action: 'Open Students Hub', tone: 'violet', icon: 'account' },
];

const conversions: Array<{ href: string; label: string; text: string; icon: IconName }> = [
  { href: '/image-to-pdf', label: 'Image → PDF', text: 'Combine images into a PDF locally.', icon: 'pdf' },
  { href: '/pdf/images', label: 'PDF → Image', text: 'Export PDF pages as a ZIP of images.', icon: 'zip' },
  { href: '/word-to-pdf', label: 'Word → PDF', text: 'Create a readable PDF from a DOCX.', icon: 'pdf' },
  { href: '/pdf/word', label: 'PDF → Word', text: 'Turn selectable PDF text into an editable DOCX.', icon: 'word' },
  { href: '/image-to-word', label: 'Image → Word', text: 'Embed images in a new DOCX document.', icon: 'word' },
  { href: '/word-to-image', label: 'Word → Image', text: 'Render simplified DOCX text to page images.', icon: 'image' },
];

export default function HomePage() {
  return <>
    <section className="hero"><div className="container hero-grid">
      <div><span className="eyebrow">Your documents. Your browser.</span><h1>CV Maker, Passport Photo Maker &amp; PDF Tools</h1><p className="hero-copy">ApplyKit brings useful document tools into one place, with browser-local processing, thoughtful document workflows, and strict safeguards for official photo requirements.</p>
        <div className="hero-actions"><Link className="button button-primary" href="/cv-maker">Build my CV <Icon name="arrow" /></Link><Link className="button button-secondary" href="/image-to-pdf">Create a PDF</Link><Link className="button button-quiet" href="#tool-directory">Explore free tools</Link></div>
        <div className="local-note"><span className="status-dot" /> Local-first files · optional AI suggestions with review</div>
      </div>
      <div className="hero-card" aria-label="ApplyKit feature summary"><div className="hero-card-top"><span>ONE PLATFORM</span><span className="pill">MVP</span></div><div className="mini-document"><div className="mini-document-line wide" /><div className="mini-document-line" /><div className="mini-document-line short" /><div className="mini-document-block" /></div><div className="hero-card-bottom"><span>Profile → documents</span><span>Private by design</span></div></div>
    </div></section>

    <section className="container section-shell"><div className="section-heading"><div><span className="eyebrow">TOOL SUITES</span><h2>Everything for your next application</h2></div><p>Start with a suite below or browse the complete free-tools directory. Gated services are labelled rather than simulated.</p></div>
      <div className="suite-grid">{suites.map((suite) => <article className={`suite-card tone-${suite.tone}`} key={suite.title}><div className="suite-card-top"><span className="tool-icon"><Icon name={suite.icon} /></span><span className="suite-kicker">{suite.title}</span></div><h3>{suite.title}</h3><p>{suite.text}</p><Link href={suite.href}>{suite.action}<span aria-hidden="true"> →</span></Link></article>)}</div>
    </section>

    <section className="container section-shell conversions-section" id="conversions"><div className="section-heading"><div><span className="eyebrow">CONVERSIONS, BOTH WAYS</span><h2>Move between your favorite formats</h2></div><p>Image, PDF, and Word workflows are linked in both directions. Word rendering is simplified and always reviewable.</p></div>
      <div className="grid-3">{conversions.map((tool) => <article className="card tool-card conversion-card" key={tool.href}><div className="tool-card-heading"><span className="tool-icon"><Icon name={tool.icon} /></span><h3>{tool.label}</h3></div><p className="small">{tool.text}</p><Link href={tool.href}>Open conversion <Icon name="arrow" /></Link></article>)}</div>
    </section>

    <section className="container section-shell" id="tool-directory"><FreeToolsCatalog /></section>
    <section className="container section-shell"><div className="info-banner"><div><span className="eyebrow">PHOTO COMPLIANCE</span><h2>Worldwide coverage without guessing</h2><p>The country selector includes the full ISO country reference. A category becomes crop-enabled only after official-source verification and explicit launch approval.</p></div><Link className="button button-secondary" href="/passport-photo-maker">View catalog status</Link></div></section>
  </>;
}
