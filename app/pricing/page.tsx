import type { Metadata } from 'next';
import Link from 'next/link';
import { ToolShell } from '@/components/tool-shell';
import {
  PRICING_PRODUCTS,
  isPayPalOrderProduct,
  usdFromCents,
} from '@/src/lib/pricing';
import {
  FREE_CORE_ROUTES,
  PAID_OUTPUTS,
  passCanCoverTool,
  type PaidOutput,
} from '@/src/lib/monetization';

export const metadata: Metadata = {
  title: 'Pricing — Free Job Seeker Tools & Seller Studio',
  description: 'ApplyKit free-core utilities, separate CV and cover-letter download credits, and six one-time PayPal products. Production checkout requires verified live configuration and owner approval.',
};

const productCodes = ['credits_single', 'credits_starter', 'credits_creator', 'job_search_pass_30d', 'seller_pro_monthly', 'seller_pro_yearly', 'pdf_image_plus_monthly', 'pdf_image_plus_yearly', 'student_pass_90d', 'all_access_pass_90d'];

function productStatus(code: string) {
  if (isPayPalOrderProduct(code)) return 'PayPal · pending owner approval';
  return 'Inactive anchor · checkout disabled';
}

function creditLabel(tool: string, mode: PaidOutput['pricingMode'], blockSize?: number, inputKind?: PaidOutput['inputKind']) {
  if (mode === 'per_character_block') return `1–2 credits per ${blockSize?.toLocaleString('en-US')}-Unicode-character block (minimum 1), using the approved measured-provider tariff`;
  if (mode === 'per_page_block') return `1 credit per ${blockSize}-${inputKind === 'words' ? 'word' : 'page'} block, charged upfront`;
  if (tool === 'seller-pack') return '1 credit per pack (up to 20 images)';
  if (tool === 'application-bundle-export') return '2 credits total: 1 for the CV + 1 for the cover letter';
  if (tool === 'cv-export' || tool === 'cover-letter-export') return '1 credit per document download';
  return '1 credit per export unit';
}

export default function PricingPage() {
  return (
    <ToolShell icon="credits" eyebrow="PRICING / PAYPAL" title="Pricing that keeps the useful core free" description="Preview documents for free. Each CV or cover-letter download costs one credit unless an in-scope active pass covers it. PayPal orders are one-time purchases; the billing page shows the active mode.">
      <div className="notice notice-warning pricing-notice"><strong>PayPal one-time products</strong><p className="small">Six products use server-side USD prices: Single credit ($2.99), Starter credit pack ($4.99), Creator credit pack ($14.99), Job Search Pass ($7.99 for 30 days), Student Pass ($14.99 for 90 days), and General/All Access ($24.99 for 90 days). Passes do not auto-renew. They remain inactive and unapproved until the confirmed owner approves all six in /admin after sandbox verification. Only PDF/Image Plus and Seller Pro are inactive subscription anchors with no checkout. Sandbox orders are tests; live orders require verified production credentials and owner approval.</p></div>

      <section className="card pricing-section">
        <h2>Free core utilities</h2>
        <p className="small">No credit, pass, or signup is required for these routes. <strong>Application Tracker and ATS Keyword Checker are always free.</strong> Manual solid-color background removal also remains a local core utility; AI subject removal is not implemented.</p>
        <div className="pricing-route-list">{FREE_CORE_ROUTES.map((route) => <Link key={route} href={route}>{route}</Link>)}</div>
      </section>

      <section className="card pricing-section">
        <h2>PayPal products</h2>
        <p className="small">Credits are spendable on paid outputs and never expire. Each pass is a fixed-term, one-time entitlement with no auto-renew. The six products below use server-side USD prices and the same owner-approval pipeline; PDF/Image Plus and Seller Pro are shown only as inactive anchors.</p>
        <div className="grid-3 pricing-product-grid">
          {productCodes.map((code) => {
            const product = PRICING_PRODUCTS.find((item) => item.code === code);
            if (!product) return null;
            const payPalSandbox = isPayPalOrderProduct(code);
            return <article className="card pricing-product" key={code}>
              <span className="pill">{productStatus(code)}</span>
              <h3>{product.name}</h3>
              <strong className="pricing-price">{product.price_cents > 0 ? `$${usdFromCents(product.price_cents)}` : 'Price not approved'}</strong>
              <p className="small">{product.product_type === 'credits' ? `${product.credits} credit${product.credits === 1 ? '' : 's'} · no expiry` : `${product.duration_days}-day pass · ${product.pass_type}`}</p>
              <p className="small muted">{payPalSandbox ? 'USD · PayPal · one-time order · approval required' : 'Inactive anchor · no checkout'}</p>
              {payPalSandbox ? <Link className="button button-secondary button-small" href="/billing">Open PayPal billing</Link> : <p className="small muted">Checkout disabled</p>}
            </article>;
          })}
        </div>
      </section>

      <section className="card pricing-section">
        <h2>Paid-output scope matrix</h2>
        <p className="small">Previews are always free. Compliance rules come before entitlements: reference-only or conflicted passport specifications cannot be exported with credits or a pass.</p>
        <div className="table-wrap"><table><thead><tr><th>Paid output</th><th>Full-export unit</th><th>Job-Search Pass</th><th>Seller Pro</th><th>Credits</th></tr></thead><tbody>
          {PAID_OUTPUTS.map((output) => <tr key={output.tool}>
            <td><strong>{output.label}</strong><br /><span className="small muted">{output.description}{!output.available ? ' Unavailable until the capability is implemented and approved.' : output.activationRequired ? ' Provider-gated; activation requires a passed measured-cost spike and budget.' : ''}</span></td>
            <td>{output.unitLabel} · {output.pricingMode === 'per_page_block' ? `${output.pageBlockSize}-${output.inputKind === 'words' ? 'word' : 'page'} blocks` : output.pricingMode === 'per_character_block' ? `${output.pageBlockSize?.toLocaleString('en-US')}-character blocks` : output.pricingMode.replace('_', ' ')}</td>
            <td>{passCanCoverTool(output.tool, 'job-search-pass') ? 'Included' : 'Not included'}</td>
            <td>{passCanCoverTool(output.tool, 'seller-pro') ? 'Included (future)' : 'Not included'}</td>
            <td>{output.available ? `${creditLabel(output.tool, output.pricingMode, output.pageBlockSize, output.inputKind)}${output.activationRequired ? ' · provider-gated' : ''}` : 'Unavailable'}</td>
          </tr>)}
        </tbody></table></div>
        <p className="small muted">Job Search Pass covers passport downloads, individual AI background downloads when that capability is implemented, OCR DOCX, CV/cover-letter downloads, and the combined CV + cover-letter ZIP. It does not auto-renew. The ZIP contains only those same two documents: without a Pass it costs 2 credits total (1 per document), and with a Pass it costs 0 extra credits. CV and cover-letter downloads are otherwise charged separately; there is no first-download or bundle discount. Credits remain the universal fallback for paid outputs not covered by an active pass. Owner-created email-access grants can cover selected available tools or all available tools and are labeled separately from Product Passes. PDF/Image Plus and Seller Pro have no checkout or grant scope. Student Pass and General/All Access use the same approval pipeline as Job Search; they are not permanent anchors. Student caps per 90 days are 15 plagiarism reports, 15 essays, 15 paraphrase documents, 30 combined summary/flashcard/test generations, 30 advanced-grammar documents, and 10 Translate blocks. General caps are 20 plagiarism reports, 20 essays, 20 Translate blocks, 50 combined AI generations, 50 advanced-grammar documents, 100 individual AI background images, 20 batch AI background images, and 30 niche searches. Cap exhaustion falls back to credits; it never hard-denies a unit.</p>
      </section>

      <section className="card pricing-section">
        <h2>How export authorization works</h2>
        <ol className="pricing-steps">
          <li>Create and review the local preview without uploading the source file.</li>
          <li>For paid exports, ApplyKit first shows the document, cost, current balance, and credits left after—or pass/email-access coverage—without charging.</li>
          <li>Confirming checks your account, active pass or email-access scope, compliance status, and credit balance on the server. A combined ZIP reserves both documents atomically—2 credits without a Pass, or 0 extra with an active in-scope Pass. Full exports are generated only after authorization.</li>
          <li>Failed unused reservations are released; retries and double-clicks reuse the same idempotency key and never charge the same attempt twice.</li>
        </ol>
        <div className="form-actions"><Link className="button button-primary" href="/billing">Open PayPal billing</Link><Link className="button button-secondary" href="/job-seekers">Explore free job seeker tools</Link></div>
      </section>
    </ToolShell>
  );
}
