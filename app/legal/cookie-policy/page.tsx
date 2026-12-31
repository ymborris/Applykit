import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Cookie Policy',
  description: 'How ApplyKit uses cookies and browser storage.',
};

export default function CookiePolicyPage() {
  return <div className="container page-shell legal-page">
    <div className="page-intro"><div className="page-intro-heading"><div><span className="eyebrow">LEGAL</span><h1>Cookie Policy</h1></div></div><p>Last updated: 31 December 2026</p></div>
    <section className="card">
      <h2>1. What we store in your browser</h2>
      <p>ApplyKit keeps browser storage minimal and purpose-limited:</p>
      <ul>
        <li><strong>Authentication session (required when signed in):</strong> Supabase Auth stores a session token in local storage so you stay signed in. Without it, account features cannot work.</li>
        <li><strong>Tool preferences:</strong> some tools remember choices (for example selected tool tabs) in local storage on your device only.</li>
        <li><strong>No advertising or tracking cookies:</strong> ApplyKit runs no advertising networks, no cross-site trackers, and no fingerprinting scripts.</li>
      </ul>
      <h2>2. What we do not do</h2>
      <p>We do not sell or share browser storage data, and the browser-local file tools never upload your documents or images anywhere — processing happens on your device.</p>
      <h2>3. Third parties that may set data when you use paid features</h2>
      <p>When you use account or checkout features, requests go to Supabase (authentication and database) and PayPal (payments) under their own policies. ApplyKit itself sets no advertising cookies.</p>
      <h2>4. Clearing storage</h2>
      <p>You can clear site data in your browser settings at any time; you will simply be signed out and preferences will reset. Questions: <a href="mailto:support@ymlux.shop">support@ymlux.shop</a> or the <Link href="/contact">contact form</Link>.</p>
    </section>
  </div>;
}
