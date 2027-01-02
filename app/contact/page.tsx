import type { Metadata } from 'next';
import { ContactForm } from '@/components/contact-form';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'Contact the ApplyKit team — form or email at support@ymlux.shop.',
};

export default function ContactPage() {
  return <div className="container page-shell contact-page">
    <div className="page-intro"><div className="page-intro-heading"><div><span className="eyebrow">SUPPORT</span><h1>Let’s talk.</h1></div></div>
      <p>Whether you are stuck on a tool, a payment, or an account, tell us what you need help with and the ApplyKit team will get back to you.</p></div>
    <div className="grid-2 contact-grid">
      <ContactForm />
      <section className="card">
        <h2>Quicker answers</h2>
        <p className="small">Most questions are already answered in the tools themselves — every paid feature shows its exact price and limits before you use it.</p>
        <h3>Payments or credits</h3>
        <p className="small">Credits and passes are per-product by design: one credit never converts into another product, and pass scopes never cross. If a payment succeeded but credits did not arrive, include the PayPal order ID in your message.</p>
        <h3>Prefer email?</h3>
        <p className="small">Write to us directly at <a href="mailto:support@ymlux.shop">support@ymlux.shop</a> — the contact form reaches the same inbox.</p>
        <h3>Legal or privacy requests</h3>
        <p className="small">See the <a href="/legal/terms-of-use">Terms of Use</a>, <a href="/legal/usage-policy">Usage Policy</a>, and <a href="/legal/cookie-policy">Cookie Policy</a>; data requests are answered from the same address.</p>
      </section>
    </div>
  </div>;
}
