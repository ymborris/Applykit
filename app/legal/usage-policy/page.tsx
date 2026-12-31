import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Usage Policy',
  description: 'Fair-use rules for ApplyKit free tools, accounts, and AI features.',
};

export default function UsagePolicyPage() {
  return <div className="container page-shell legal-page">
    <div className="page-intro"><div className="page-intro-heading"><div><span className="eyebrow">LEGAL</span><h1>Usage Policy</h1></div></div><p>Last updated: 31 December 2026</p></div>
    <section className="card">
      <h2>1. Fair use of free tools</h2>
      <p>Free tools run locally in your browser and are free for personal, study, and small-business use. Automated or scripted mass processing, resale of outputs as a service, or any use that degrades the Service for others is not permitted.</p>
      <h2>2. Accounts</h2>
      <p>One person per account. You are responsible for your credentials. Do not create accounts to circumvent limits, and do not share or sell account access.</p>
      <h2>3. AI features</h2>
      <p>AI features are draft assistants bound by strict anti-fabrication prompts and honest disclaimers shown in the interface. Free AI previews are rate-limited and counted against the platform budget; do not automate them or attempt to bypass the limits. Paid AI units require a valid reservation and never run without an explicit activation recorded by the platform owner.</p>
      <h2>4. Plagiarism and similarity previews</h2>
      <p>Similarity previews compare your own draft against public web results and are clearly labelled as not equivalent to commercial plagiarism databases. Do not present an ApplyKit preview as a Turnitin-grade or institutional clearance certificate, and do not use the Service to enable plagiarism.</p>
      <h2>5. Content you must not submit</h2>
      <p>Illegal content; content that infringes copyright, privacy, or other rights; malware; personal data of third parties without their consent; or content that violates any school, employer, or platform policy you are subject to. We may remove abusive content and suspend accounts that violate this policy.</p>
      <h2>6. Rate limits and enforcement</h2>
      <p>Limits that exist (free AI previews per hour, per-account rates, credit checks) are enforced server-side and are shown honestly in the interface. Violations may lead to limits, suspension, or termination without refund where abuse is involved.</p>
      <h2>7. Reporting</h2>
      <p>Report misuse or rights violations to <a href="mailto:support@ymlux.shop">support@ymlux.shop</a> or via the <Link href="/contact">contact form</Link>.</p>
    </section>
  </div>;
}
