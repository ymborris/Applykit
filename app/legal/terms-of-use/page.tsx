import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Terms of Use',
  description: 'The terms that govern your use of ApplyKit tools and services.',
};

export default function TermsOfUsePage() {
  return <div className="container page-shell legal-page">
    <div className="page-intro"><div className="page-intro-heading"><div><span className="eyebrow">LEGAL</span><h1>Terms of Use</h1></div></div><p>Last updated: 31 December 2026</p></div>
    <section className="card">
      <h2>1. Acceptance</h2>
      <p>By using ApplyKit (the “Service”), you agree to these Terms of Use. If you do not agree, do not use the Service. The Service is operated by the ApplyKit team and can be reached at <a href="mailto:support@ymlux.shop">support@ymlux.shop</a>.</p>
      <h2>2. What ApplyKit does</h2>
      <p>ApplyKit provides browser-local document, image, and PDF tools, plus optional account features (credits, passes, AI assistance). Files you process with the local tools stay in your browser and are not uploaded. Features that explicitly require an account or server processing are described as such in the interface.</p>
      <h2>3. Your content and your responsibility</h2>
      <p>You keep all rights to documents, images, and text you process. You confirm you own or have permission to use everything you submit. AI-assisted output (essays, summaries, reports, similarity previews) is draft assistance only: <strong>you must review, edit, and verify every output before any use</strong>. ApplyKit does not guarantee that any output is accurate, complete, original, plagiarism-free, or acceptable to any institution, employer, or government authority.</p>
      <h2>4. No official acceptance guarantee</h2>
      <p>Photo specifications, CV templates, and document guidance are researched from official public sources and cited in the interface, but ApplyKit is not affiliated with any government, and <strong>no government or institutional acceptance is guaranteed</strong>. Always confirm requirements with the receiving authority before submitting anything.</p>
      <h2>5. Payments, credits, and passes</h2>
      <p>Paid features use prepaid credits or time-limited passes. One credit is one unit of the specific product it was bought for; credits never convert into a different product, and pass scopes (student, job-search, seller, general) never cross. Prices are shown before checkout; promotional discounts, when active, are applied automatically at checkout. Payments are processed by PayPal; ApplyKit never stores card data.</p>
      <h2>6. Acceptable use</h2>
      <p>Do not use the Service to break the law, infringe others’ rights, submit content you have no right to use, attempt to bypass paid limits, abuse the free tiers with automation, or interfere with the Service’s operation. See the <Link href="/legal/usage-policy">Usage Policy</Link> for details.</p>
      <h2>7. Availability and changes</h2>
      <p>The Service is provided “as is” and “as available”. Features may change or be discontinued; free tools may gain fair-use limits that are always shown in the interface. We may update these Terms; material changes will be reflected by the “Last updated” date above.</p>
      <h2>8. Limitation of liability</h2>
      <p>To the maximum extent permitted by law, ApplyKit is not liable for indirect or consequential damages, rejected applications, lost opportunities, or data loss arising from use of the Service, and total liability is limited to the amount you paid to ApplyKit in the twelve months before the claim.</p>
      <h2>9. Contact</h2>
      <p>Questions, disputes, or takedown requests: <a href="mailto:support@ymlux.shop">support@ymlux.shop</a> or the <Link href="/contact">contact form</Link>.</p>
    </section>
  </div>;
}
