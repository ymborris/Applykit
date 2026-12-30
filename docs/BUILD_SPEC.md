# ApplyKit — BUILD_SPEC

**Document status:** Founder-approved with the worldwide passport-photo scope update; Phase 0 gates remain

**Last updated:** 2026-12-28

**Domain decision:** `applykit.ymlux.shop` — the founder confirmed that this domain is already owned. No domain purchase is required.

**Founder decision — 2026-12-28:** Approved this specification with one update: the Passport Photo crop tool must cover **all countries worldwide**, not only the USA and Canada. Official-source verification remains mandatory before any country/category export or public spec page.

**Approval gate:** Spec approval does not waive the Phase 0 verification, model, payment, DNS/trademark, hosting, preview, or credit gates. The founder’s 2026-12-28 decision authorizes a **local-only Next.js MVP scaffold** on the current branch; production MVP approval, production deployment, payments/KYC, Netlify hosting changes, MarketLift changes, and merging PR #1 remain separate gates.

**Implementation decision — 2026-12-28:** Finish the feasible Phase 0 work and start building the Next.js MVP locally on `arena/cb5f7dbd-applykit`. The initial scaffold includes browser-local image/PDF tools, a worldwide country reference with unverified passport categories disabled, optional Supabase auth configuration, and a local Supabase schema draft. No external ApplyKit project or production resource was created by that initial scaffold.

**Supabase amendment — 2026-12-28:** The founder subsequently authorized a separate ApplyKit Free project in the same Supabase login and existing organization as MarketLift, without creating another account or organization for quota. The ApplyKit project was created in `us-west-2`; the initial schema, country seed, and owner-role migrations were applied from Git to ApplyKit only. The owner/admin control center was added with owner-only role management. Netlify Deploy Previews are the intended test path, but Netlify is unavailable in the current sandbox, so no preview was created and Vercel was not substituted. No production deployment, payments/KYC, MarketLift change, or PR merge is authorized by this amendment.

**Account/auth amendment — 2026-12-28:** The founder requested self-service visitor accounts like MarketLift, including email/password signup for the founder and visitors and purchase/entitlement management. Google signup was subsequently deferred by the founder and is not part of the current MVP. The `/admin` backend supports founder email/password registration and sign-in; a private confirmed-email trigger assigns owner access only to the configured founder email. The local UI also supports passwordless email links and RLS-scoped account purchase/entitlement views. No password is generated or stored in Git, and the trigger never inserts directly into `auth.users`. Production email delivery and live payments/KYC remain separate gates. This request does not enable production deployment, hosting/DNS changes, MarketLift changes, or a PR merge.

**Sandbox payment amendment — 2026-12-28:** The founder requested payments and purchase management for the local MVP, including sandbox checkout, purchase history, credit fulfillment, subscriptions, cancellation, and refunds. The implementation is provider-agnostic and uses zero-price sandbox products only: it does not collect card data, make real charges, submit KYC, or enable a live provider. Live provider checkout, production deployment, hosting/DNS changes, MarketLift changes, and PR #1 merge remain separately gated. The payment migration is applied to ApplyKit only; no real founder registration/login or owner assignment has been performed by this work.

**Provider framework implementation — 2026-12-28:** The server-only payment and email frameworks include provider interfaces, no-network mock implementations, PayPal Orders API sandbox/live REST adapters with explicit live gates, native PayPal webhook verification, and a Resend REST adapter with an explicit real-send gate. Checkout, capture, purchase management, native webhook, and authenticated receipt routes now invoke the frameworks. Migration `20261228000005_provider_checkout` is applied to ApplyKit only and adds provider references and receipt tracking without seeding paid prices. Live PayPal still requires production mode, explicit approval, live credentials, and an approved paid catalog; real Resend delivery requires explicit opt-in. No PayPal/Resend credentials or production deployment configuration are included.

**PayPal sandbox-first amendment — 2026-12-28:** The founder approved exactly four USD products for PayPal sandbox one-time orders: `credits_single` ($2.99, 1 credit), `credits_starter` ($4.99, 5 credits), `credits_creator` ($14.99, 20 credits), and `job_search_pass_30d` ($7.99, 30 days, no auto-renew). PDF/Image Plus and Seller Pro remain inactive anchors with no checkout. Job Search Pass scope is passport downloads, individual AI background downloads, OCR DOCX, CV/cover-letter downloads, and the combined CV + cover-letter ZIP. The ZIP contains only those same two documents: it costs 2 credits total without a Pass (1 per document) and 0 extra with an active Pass; credits remain the universal fallback for other paid outputs. Local migrations `20261228000010_paypal_sandbox_first.sql` and `20261228000011_live_payments_and_document_credits.sql` implement this scope and keep live checkout locked pending owner approval and verified production configuration. They have not been pushed or applied remotely.

## Local implementation progress — 2026-12-28

This is an implementation-status note, not a production approval or a waiver of any Phase 0 gate.

- **Phase 1 local scaffold:** browser-local CV/cover-letter PDFs, application bundles, image/PDF utilities, worldwide country reference with unverified crop/export disabled, optional Supabase auth/account/admin/billing scaffolding, and sandbox purchase flows. The photo catalog now contains six launch-enabled official-source records: one editable US DS-160/DS-1648 digital preset and five reference-only Canada/UK channel records. UK customer/examiner conflicts remain visible and block editing.
- **Phase 2 local tools:** PDF text, simple DOCX, PNG-page ZIP, English OCR with pinned local Tesseract assets, heuristic scanned-page detection, structured OCR layout/proofreading, page-block-priced DOCX authorization, free local visual-crop previews and reviewed DOCX export (no standalone visual ZIP), deterministic ATS keyword review, mounted Niche Finder/Seller Keyword Research, and Seller Studio exact-size listing packs plus user-owned mockup compositing. Manual solid-color removal and uniform-border auto-crop are browser-local; no AI subject-removal model is claimed.
- **Phase 3 local tools:** browser-local application tracker with CSV export, AES-256 PDF password protection with advisory reader permissions, visible signature stamps, and Brand Kit JSON/CSS/logo/favicon/asset ZIP export. Visible stamps are not cryptographic digital signatures; certificate-backed signing and any public API remain unimplemented.
- **Phase 4 local tools:** PDF rotate/organize/rearrange/watermark/page-number workflows and permanent image-only redaction; numeric/box/highlight image crop, custom-aspect and custom-angle rotation, and batch resize/crop/convert/rotate ZIP export. Redaction flattens every page and does not modify the source. These are browser-local utilities, not server processing APIs.
- **Runtime privacy:** source files are processed in the browser. PDF.js and OCR runtime/model assets are served from ApplyKit's own origin; no processing API or stock-media service is used.
- **Local validation — 2026-12-28:** `npm run typecheck`, `npx vitest run` (22 files / 71 tests), `npm run test:e2e` (10 tests), `git diff --check`, and `npm run build` (50 pages) passed against a fresh production preview. Browser coverage includes PDF rotation/redaction/visible-signing downloads, image crop and batch ZIPs, local OCR with no external processing requests, unauthenticated download rejection, and the disabled passport/background-removal gates. An earlier real OCR smoke recognized “ApplyKit OCR smoke test” with 94% confidence and returned structured blocks.
- **Bug-fix batch validation — 2026-12-28:** `npm run typecheck`, `npm test` (27 files / 92 tests), `npm run test:e2e` (15 tests), and `npm run build` (53 pages) passed against the local production preview. Additional browser smoke checks covered multi-image combined-PDF ZIPs, custom-angle PNG output, chronology editing, four CV templates with reviewed auto-fill approval, rendered conversion previews, transparent background-removal output, and reviewed OCR visual export authorization.
- **Photo maker validation — 2026-12-28:** `npm run typecheck`, `npm test` (28 files / 104 tests), all 16 Playwright tests against the production server plus development-server passport smoke tests, `npm run build` (59 pages), and `git diff --check` passed. Browser coverage includes the US 600×600 JPEG download and decoded dimensions, the 240,000-byte ceiling, invalid-dimension rejection, automatic-estimate failure with manual recovery, unsupported-country gating, Canada reference-only upload/preview, and visible UK source conflicts. Privacy assertions found no external processing requests. The temporary port-3001 servers were stopped; no public deployment was performed.
- **Bug-fix batch validation — 2026-12-28:** `npm run typecheck`, `npm test` (30 files / 110 tests), all 21 Playwright tests against the local production preview, `npm run build` (61 pages), and `git diff --check` passed. Coverage includes organize-without-rotation, crop/highlight alignment and off-screen dragging, content-driven CV cards and shared PDF sections, complete Brand Kit assets with a decoded favicon, ungated local background removal, and automatically generated sitemap/robots metadata routes. This validation did not include a production deployment, release, DNS change, or PR merge.
- **Monetization v2 validation — 2026-12-28:** `npm run typecheck`, `npm test` (32 files / 119 tests), all 22 Playwright tests against the local production preview, `npm run build` (63 pages), and `git diff --check` passed. Browser coverage includes actual multi-page OCR pricing labels, Seller Research tab order, real Seller pack image counts, and unauthenticated passport/CV authorization gates. A unit regression also verifies that a lost authorization response reuses the same idempotency key. No production deployment, remote migration, live payment, DNS change, or PR merge was performed.
- **SQL and license status:** the previously applied version of migration `20261228000006_pricing_ledger_fulfillment.sql` was applied in order to a disposable embedded PostgreSQL 19 instance with a minimal local `auth` compatibility schema; 17/17 integration scenarios passed, including RLS, snapshot/refund handling, legacy backfill, provider boundaries, concurrent idempotency, and download replay. It was subsequently applied to ApplyKit only as remote migration version `20261229005140`; read-only remote checks confirmed the new columns/functions and inactive price anchors. The later local migrations `20261228000008_monetization_v2.sql` through `20261228000011_live_payments_and_document_credits.sql` have also been applied in order to disposable local PGlite databases; atomic document/bundle charges, key/collision boundaries, and sandbox refund retries passed locally. They remain unapplied remotely. The bundled English model matches the pinned npm `4.0.0_best_int` asset. The tessdata license was verified byte-for-byte against upstream `tesseract-ocr/tessdata_best` (SHA-256 `a6cba85bc92e0cff7a450b1d873c0eaa2e9fc96bf472df0247a26bec77bf3ff9`); see `public/ocr/NOTICE.md`.
- **Monetization v2 local status:** the confirmed scope is recorded in `src/lib/monetization.ts` and the local corrective migrations. Job-Search Pass covers passport downloads, individual AI background downloads when implemented, OCR DOCX, CV/cover-letter downloads, and the combined two-document ZIP. The ZIP costs 2 credits total without a Pass and 0 extra with a Pass; it is packaging, not a free extra document. Seller Pro remains a future live product for niche reports, Seller listing/mockup packs, and expanded Brand Kit; PDF/Image Plus has no confirmed export scope. Positive-price anchors and Seller Pro sandbox checkout remain inactive. Migrations `20261228000008_monetization_v2.sql` through `20261228000011_live_payments_and_document_credits.sql` are local and unapplied remotely, so remote paid authorization is not enabled by this work.
- **Still external or incomplete:** official-source conflict resolution and additional country records, DNS/trademark clearance, payment eligibility/KYC and live prices, Netlify actuals/reset/snapshot decisions, owner bootstrap, production email, live PayPal/webhook finalization, production deployment, and explicit production MVP approval. Cloud document sync and a complete cloud dashboard are not simulated.

## 1. Source of truth and scope

This specification expands the founder's ApplyKit brief, Hosting Amendment 1, Admin Credit Dashboard Amendment 2, and the branch/preview workflow. The founder's brief remains the product source of truth; official government sources control photo requirements.

- Build one ApplyKit platform with one account, one shared entitlement/credit balance, and multiple tool suites.
- The Passport Photo crop tool has worldwide coverage: all countries are in scope, not only the USA and Canada. USA/Canada are initial research records, not a product limitation.
- Do not modify MarketLift. ApplyKit has its own repository, Netlify site, and Supabase project.
- Use Next.js, Supabase Auth, and Netlify patterns, subject to the hosting budget rules below.
- Core image/PDF processing runs in the browser. Files must not be uploaded for processing.
- No AI title/description generator in the core product and no per-use server AI/API cost for core tools.
- No RMBG-2.0 weights or other non-commercially licensed model weights in the commercial MVP.
- No unlicensed stock media in Seller Studio mockups.
- The initial public photo-spec catalog must contain only records with complete official-source verification. Draft, conflicting, and unknown records remain private or reference-only.

## 2. Brand, domain, and launch positioning

- Public brand: **ApplyKit**.
- Tagline direction: **CV Maker, Passport Photo Maker & PDF Tools**.
- Canonical launch URL: `https://applykit.ymlux.shop`.
- The earlier phased plan to buy `applykit.com` or a fallback domain is superseded by the founder's decision to use the already-owned `applykit.ymlux.shop` domain. Do not purchase another domain for the initial launch.
- Ownership is a founder-confirmed decision, not an independently verified DNS/registrar result. DNS and Netlify custom-domain configuration must be checked during deployment setup.
- A trademark/brand clearance check is still a public-launch gate; owning a domain does not establish trademark clearance.
- SEO keywords belong in descriptive page titles, URLs, and content. The brand name is not a keyword substitute.

### Canonical URL examples

- `/passport-photo-maker/us-green-card-lottery`
- `/passport-photo-maker/us-nonimmigrant-visa`
- `/passport-photo-maker/canada-visitor-visa`
- `/cv-maker`
- `/image-to-pdf`

## 3. Platform shape and routes

### 3.1 Route plan

Public tool and specification pages are statically generated where possible. The interactive tool is a client-side application; there is no per-visit server rendering for public pages.

| Route | Purpose | Phase |
| --- | --- | --- |
| `/` | Platform home and suite navigation | 1 |
| `/passport-photo-maker` | Worldwide country/category selector and browser-local editor | 1 |
| `/passport-photo-maker/[specSlug]` | Static SEO page and entry point for one verified spec from any country | 1 |
| `/cv-maker` | CV editor using the saved profile | 1 |
| `/cover-letter-maker` | Cover letter using the same saved profile | 1 |
| `/application-bundle` | CV + cover-letter ZIP only; 2 credits total without a Pass, 0 extra with an active in-scope Pass | 2 |
| `/background-remover` | Browser-local solid-color removal and uniform-border auto-crop | 1 |
| `/image-to-pdf` | Single-image PDF; multiple images in a ZIP containing one combined PDF | 1 |
| `/pdf/merge` | Merge PDFs | 1 |
| `/pdf/split` | Split PDFs | 1 |
| `/pdf/compress` | Compress PDFs | 1 |
| `/image/compressor` | Image compression by target size or quality | 1 |
| `/image/converter` | JPG/PNG/WebP/AVIF conversion | 1 |
| `/image/resize` | Resize with explicit dimensions | 1 |
| `/image/crop`, `/image/rotate`, `/image/batch` | Local crop/rotate and batch resize/crop/convert/rotate ZIP workflows | 4 |
| `/account` | Account and profile preferences | 1 |
| `/dashboard` | Saved documents, downloads, and entitlements | 1 |
| `/billing` | Credit purchases and payment history | 1 |
| `/admin/hosting` | Admin-only Netlify credit dashboard | 1 |
| `/pdf/word`, `/pdf/images`, `/pdf/text`, `/pdf/ocr` | Additional PDF utilities, scan detection, and proofread OCR | 2 |
| `/pdf/rotate`, `/pdf/organize`, `/pdf/watermark`, `/pdf/page-numbers`, `/pdf/redact` | Local PDF editing and permanent flattened redaction | 4 |
| `/ats-checker` | Text-only job-ad/CV matching | 2 |
| `/application-tracker` | Saved jobs and status pipeline | 3 |
| `/seller/studio` | User-owned mockups, listing packs, and complete local Brand Kit assets | 2 |
| `/pdf/protect`, `/pdf/sign` | Protection and signing | 3 |

A spec page is not public merely because a row exists in the database. An editable spec page requires `verification_status = verified`, complete required fields, `launch_enabled = true`, and explicit operation permission. A conflicted record may be public only as a reference-only page with `launch_enabled = true`, empty `allowed_operations`, and its conflicts displayed; it can never enable crop/export.

The passport catalog is worldwide. The interactive country selector uses a complete ISO 3166-1 alpha-2 country/territory reference. If a country has no verified category yet, it is labelled “requirements being verified” and Crop remains disabled; public SEO pages are generated only for verified, launch-enabled specs. This preserves worldwide coverage without publishing guessed requirements.

### 3.2 Product suites

- **Suite A — Job Hunt:** CV, cover letter, passport/ID photo maker, application bundle; ATS checker and application tracker later.
- **Suite B — PDF Suite:** image-to-PDF, merge, split, compress first; conversion, text, and OCR later; protect/sign later.
- **Suite C — Image Suite:** background remover, compressor, converter, and batch resize/crop.
- **Suite D — Seller Studio:** later, with batch ZIP processing, own/licensed mockup scenes, exact listing-image exports, and Brand Kit. No AI title generator.

## 4. Photo specification database

### 4.1 Required record structure

Each `photo_specs` record must support the following fields. A missing value is `unknown`, never a guessed value.

| Field | Representation / rule |
| --- | --- |
| `slug`, `country_code`, `category`, `category_label` | Stable unique identifiers and user-facing labels |
| `document_channel` | `digital_upload`, `paper_print`, or an explicitly named combined workflow |
| `verification_status` | `draft`, `verified`, `conflict`, or `retired` |
| `launch_enabled` | Boolean; true only for an approved editable record or an explicitly approved reference-only page |
| `print_width_mm`, `print_height_mm` | Exact value or an explicitly labelled minimum/maximum range |
| `print_width_in`, `print_height_in` | Source-consistent inch values |
| `digital_min_width_px`, `digital_min_height_px` | Minimum dimensions, where applicable |
| `digital_max_width_px`, `digital_max_height_px` | Maximum dimensions, where applicable |
| `digital_exact_width_px`, `digital_exact_height_px` | Exact dimensions, where applicable |
| `allowed_formats` | Source-backed list; do not infer PNG/JPEG support |
| `max_file_size`, `file_size_unit` | Source value and unit wording; byte conversion must be explicit |
| `dpi` | Required DPI, scan DPI, or `unknown` |
| `head_size` | Millimetres and/or percentage, with chin/crown definition |
| `eye_line` | Position and measurement direction, where specified |
| `background_colour` | Required colour or allowed colour range |
| `copies_required` | Digital and printed quantities, including interview requirements |
| `recency_limit` | Maximum age and current-appearance rule |
| `glasses_rules`, `head_covering_rules` | Source-backed rules and exceptions |
| `print_paper_rules` | Paper/printing/professional-print requirements |
| `professional_photographer_required` | Boolean or `unknown` |
| `original_unaltered_required` | Boolean or `unknown` |
| `diy_photo_permitted` | `true`, `false`, or `unknown` |
| `background_replacement_permitted` | `true`, `false`, or `unknown` |
| `allowed_operations` | Explicit crop/resize/background/edit permissions; unknown operations are disabled |
| `official_source_url` | Canonical official source URL |
| `source_title`, `source_modified_date` | Source metadata when published |
| `last_verified_date` | Date the source was checked, currently 2026-12-28 for the research below |
| `conflicts` | Structured list of conflicting source statements and resolution owner |
| `disclaimer` | Required no-guarantee/official-discretion notice |

A separate `photo_spec_sources` table should retain one row per source observation: spec ID, URL, source title, source modified date, checked date, exact relevant excerpt or structured observation, and conflict notes. Do not overwrite an older source observation without retaining its audit history.

### 4.2 Verification and operation rules

1. Use official government or official program sources only. Do not use memory, photo-tool vendors, blogs, or search snippets as the final authority.
2. Record the URL and last-checked date on every spec page. Recheck the source before launch and whenever a source changes.
3. If sources conflict, set `verification_status = conflict`, show the conflict to the founder, and do not guess. A public page cannot use a conflicted field as a hard requirement. A conflict confined to an explicitly excluded, out-of-scope field may be recorded in `excluded_conflicts` on an otherwise verified channel-scoped record. A conflict over whether editing is allowed requires `verification_status = conflict` and a reference-only page; it cannot be cleared to enable editing.
4. `diy_photo_permitted` does not imply that every edit is allowed. Cropping, resizing, background replacement, retouching, filters, and AI editing are separate operations.
5. `background_replacement_permitted = unknown` means the background-removal/replacement control is disabled for that spec. The general Background Remover remains available separately.
6. If professional/original/unaltered requirements make a DIY editor unsuitable, use `reference_only`: show the official requirements and a specification sheet/reference, but do not label an edited output as compliant or sell it as an accepted photo. The founder must approve any reference-download behavior.
7. Every spec page displays: “ApplyKit helps with sizing and formatting. It does not guarantee acceptance. The issuing authority makes the final decision. Check the official requirements before submitting.”
8. The interactive country selector is backed by a complete worldwide country reference. For each country, category options come only from verified records for that country. If no verified category exists, show “requirements being verified” and disable Crop. Canada must never offer Green Card Lottery, and the USA must never offer Permanent Residence Card.
9. Worldwide coverage does not permit unverified export or publication. A country/category becomes crop-enabled only when its record is verified, complete, launch-enabled, and its requested operation is permitted.

### 4.3 Official-source research register

The following are research findings, not a claim that every record is ready for public launch. The “last checked” dates below are the date this research was performed.

#### US-01 — `us-nonimmigrant-visa` — DS-160/DS-1648 digital upload

- **Country/category:** USA / nonimmigrant visa, online DS-160 or DS-1648.
- **Digital:** square image, minimum 600×600 px and maximum 1200×1200 px; JPEG; 24-bit colour in sRGB; file size less than or equal to 240 kB; compression ratio less than or equal to 20:1. The source uses “kB”; the implementation must record the byte/unit convention rather than silently guessing it.
- **Print/scanned route:** 2×2 inches (51×51 mm); an existing photo scanned at 300 pixels per inch (12 pixels per millimetre).
- **Composition:** digital head height 50–69% of image height, including hair to chin; eye height 56–69% measured from the bottom.
- **Background/recency:** plain white or off-white; colour; taken within six months and reflecting current appearance.
- **Copies:** one digital upload for the online form; some embassies/consulates require one printed photo, so the post's instructions must be checked.
- **Glasses/head covering:** general visa guidance says eyeglasses are not allowed except rare documented medical circumstances; religious/medical head-covering exceptions are described on the official page.
- **DIY/alteration:** self-taken photos are allowed, but photos must not be digitally enhanced or altered to change appearance. The State Department describes its tool as crop/resize only. Background replacement is not explicitly verified here and must remain disabled until researched.
- **Conflict:** the general photo-requirements page gives a printed head range of 22–35 mm, while the composition template gives 25–35 mm. Do not use a printed head-size gauge until this is resolved. The digital percentage rule is consistent across the checked pages. The DS-160/DS-1648 digital preset therefore records this as `excluded_conflicts`, excludes the printed head-size field, and remains editable only for crop/resize. The accepted digital range is 600–1200 px square; 600×600 is the default because the State Department tool produces that exact output.
- **Sources, last checked 2026-12-28:**
  - https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos.html
  - https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos/digital-image-requirements.html
  - https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos/photo-composition-template.html

#### US-02 — `us-immigrant-visa` — DS-260 interview print route

- **Country/category:** USA / immigrant visa using Form DS-260.
- **Print:** 2×2 inches (51×51 mm), on photo-quality paper.
- **Copies:** two identical printed photos at the immigrant visa interview.
- **Other fields:** the general visa composition, background, recency, glasses, and head-covering rules apply as described on the official photo page. A digital-upload specification is not established by this research and must not be inferred.
- **DIY/alteration:** self-taken photos are allowed, but no digital enhancement or alteration to change appearance. Background replacement remains unverified/disabled.
- **Launch state:** reference/print research only until the complete record and channel are approved.
- **Source, last checked 2026-12-28:** https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos.html

#### US-03 — `us-green-card-lottery` — Diversity Visa digital entry

- **Country/category:** USA / Diversity Visa (DV) program digital entry. This is not Canada PR and must remain a separate category.
- **Digital:** exactly 600×600 px, square, JPEG, less than or equal to 240 kB. The general digital-image page also states compression ratio less than or equal to 20:1.
- **Scanned route:** 2×2 inches (51×51 mm) scanned at 300 pixels per inch (12 pixels per millimetre).
- **Composition:** head 50–69% of image height; eye height 56–69% from the bottom; colour; plain white or off-white background; taken within six months.
- **Copies:** one digital image for entry; DV selectees bring two identical printed 2×2-inch photos to the interview.
- **DIY/alteration:** self-taken photos are allowed; manipulated photos are not. The official crop tool supports cropping/resizing only. Background replacement is not explicitly verified and remains disabled.
- **Annual-cycle gate:** the checked DV-2026 instructions are historical for the current date. Recheck the instructions for the active DV entry cycle before launch; do not hardcode DV-2026 dates or eligibility.
- **Sources, last checked 2026-12-28:**
  - https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos.html
  - https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos/digital-image-requirements.html
  - Historical annual reference only: https://travel.state.gov/content/dam/visas/Diversity-Visa/DV-Instructions-Translations/DV-2026-Instructions-Translations/DV%202026%20Plain%20Language%20Instructions%20and%20FAQs.pdf

#### CA-01 — `canada-permanent-residence-digital` — PR portal digital photo

- **Country/category:** Canada / Permanent Residence or PR Card, Permanent Residence Portal digital upload.
- **Digital dimensions:** between 715×1000 and 2000×2800 pixels; file size 4 MB or less.
- **Format conflict:** the current page's “Format and size” section says `.jpeg` or `.jpg`, while another section on the same page and the official PDF mention JPEG or PNG. Keep the record in `conflict` for format until resolved; do not silently promise PNG.
- **Copies/recency:** one digital photo; taken no more than 12 months before applying and reflecting current appearance.
- **Background/quality:** plain, untextured white; colour or black and white; clear, sharp, uniformly lit, natural skin tones, no shadows/glare/flash reflections.
- **Professional/originality:** the page says to go to a commercial photographer or studio. It requires an original photo not taken from an existing photo or altered in any way. It describes cropping/background changes as alterations while also describing portal positioning/cropping; this must be clarified rather than interpreted as blanket permission to edit.
- **DIY/background replacement:** conservative launch policy is `false` for a compliant DIY edited export and background replacement. At most, offer an explicitly labelled reference/specification sheet after founder approval; never promise acceptance.
- **Sources, last checked 2026-12-28:**
  - https://www.canada.ca/en/immigration-refugees-citizenship/services/permanent-residents/card/photos.html (page date modified 2026-03-26)
  - https://www.canada.ca/content/dam/ircc/migration/ircc/english/information/applications/guides/pdf/5445eb-e.pdf

#### CA-02 — `canada-permanent-residence-paper` — PR paper application

- **Country/category:** Canada / Permanent Residence or PR Card, paper application.
- **Print:** 50×70 mm (2×2¾ inches); head chin-to-crown 31–36 mm, excluding hair.
- **Copies/recency:** two identical photos; taken within 12 months.
- **Background/quality:** plain untextured white; colour or black and white; clear, sharp, uniformly lit, natural skin tones.
- **Professional/printing:** commercial photographer; professionally printed on plain, high-quality photo paper. Home printing on heavyweight paper is not accepted.
- **Originality/back:** original and unaltered. The back of one photo must include name, date of birth, studio name/complete address, and date taken; stick-on labels are not accepted.
- **DIY/background replacement:** `false`; reference only. Do not offer a self-service “compliant” edited export.
- **Source, last checked 2026-12-28:** https://www.canada.ca/en/immigration-refugees-citizenship/services/permanent-residents/card/photos.html

#### CA-03 — `canada-visitor-visa` — Temporary Resident Visa paper route

- **Country/category:** Canada / Temporary Resident Visa application photograph specifications. Do not automatically extend this record to every study/work-permit category.
- **Print:** the official page says the frame size must be **at least** 35×45 mm (1⅜×1¾ inches), not exactly 35×45 mm. Head chin-to-crown 31–36 mm.
- **Copies/recency:** two identical photographs, taken within six months; black and white or colour.
- **Background/paper:** plain white or light-coloured background; quality photographic paper. Digital photographs must not be altered in any way.
- **Glasses/head covering:** non-tinted prescription glasses are allowed when eyes are clearly visible and frames do not cover them; sunglasses are not acceptable. Religious head coverings must not obscure full facial features.
- **Digital dimensions/DPI:** not stated on this page; mark unknown rather than copying another Canadian category's values.
- **DIY/background replacement:** not established by this research; keep unknown/disabled pending category-specific verification.
- **Freshness flag:** the official page was checked on 2026-12-28 but displays `Date modified: 2011-04-26`. Reverify against the active application guide before implementation.
- **Source, last checked 2026-12-28:** https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/temporary-resident-visa-application-photograph-specifications.html

#### UK-01 — `uk-visa-digital` — UK visa/permission digital facial photo

- **Country/category:** United Kingdom / visa or permission digital facial photo. This is separate from the UK passport record below.
- **Digital:** vertical JPG/JPEG; at least 600×750 px; at least 50 KB and no more than 6 MB. The customer page requires a clear, colour, well-lit photo, a plain light-coloured background, the whole head and top of shoulders, and no other people or objects.
- **Alteration/operations:** the customer page says the photo must not be altered by computer software or other means, gives filters as an example, and prohibits mirroring/flipping. It permits a phone or tablet photo, but does not establish permission for background replacement, retouching, or AI editing.
- **Conflict:** HM Passport Office examiner guidance version 51 (updated 4 March 2026), §3.15, can accept some digitally edited photos when likeness is preserved, including background shadow/mark removal and brightness/contrast filters. It rejects facial enhancement and filters that add textures/special effects or change apparent age. This is not permission to apply those operations to a customer export: the customer-facing “unaltered” wording remains in conflict.
- **Launch state:** `verification_status = conflict`; `launch_enabled = true` only for the reference-only customer-requirements page; `allowed_operations = []`. Background replacement, filters, retouching, cropping, resizing, and compliant edited export remain disabled because the conflict is unresolved. The examiner workflow is not customer permission to edit.
- **Sources, last checked 2026-12-28:**
  - https://www.gov.uk/guidance/how-to-take-a-photo-for-a-visa-application-or-permission (published 12 February 2026)
  - https://www.gov.uk/government/publications/photographic-standards/photo-standards-accessible (version 51, especially §3.15)

#### UK-02 — `uk-passport-digital` — UK passport online digital photo

- **Country/category:** United Kingdom / passport online Digital Customer Service upload; do not merge with the UK visa record.
- **Digital:** at least 600×750 px; at least 50 KB and no more than 10 MB; clear, colour, and unaltered by computer software. A new photo is required in the last month. For a photo taken on the applicant's own device, the page says to include head, shoulders, and upper body and explicitly says: “Do not crop your photo - it will be done for you.”
- **Paper/examiner distinction:** the examiner guide describes paper photos as 45 mm high × 35 mm wide with crown-to-chin head size 29–34 mm, and describes HMPO's own cropping/centring of scanned paper photos. Those examiner operations are not customer permission to crop or edit a digital upload.
- **Conflict/launch state:** customer “unaltered”/“do not crop” wording conflicts with the examiner guide's acceptance of some edits/filters and its paper-photo processing workflow. Keep `verification_status = conflict`, with `launch_enabled = true` only for the reference-only customer-requirements page and `allowed_operations = []` until the customer operation rules are resolved. Do not transfer the 10 MB passport limit to the 6 MB visa limit.
- **Sources, last checked 2026-12-28:**
  - https://www.gov.uk/photos-for-passports
  - https://www.gov.uk/government/publications/photographic-standards/photo-standards-accessible (version 51, §§3.15 and 6.4)

#### EU-01 — `schengen-visa-icao` — Schengen visa ICAO/photo route (research only)

- **Country/category:** Schengen visa application; destination consulate and document channel must be established before creating a country/category-specific preset. Do not treat this as one universal digital-upload specification.
- **European Commission route:** the official application page requires an ICAO-compliant photo and directs applicants to the destination consulate. The Commission-hosted ICAO PDF is indexed with a six-month recency limit, 35–40 mm width, and a face occupying 70–80% of the photograph, but direct PDF retrieval failed; those excerpts are observations, not a complete verified record.
- **Direct France-Visas instructions:** the English instruction document says no more than six months old, 35–40 mm wide, face 70–80%, sharp/clear/high-quality, colour-neutral, plain light-coloured background, uniform lighting, and no shadows/flash reflections. The French visa document instead states 35 mm wide × 45 mm high, face 32–36 mm from chin to crown excluding hair, and a uniform light blue/grey background with white prohibited. These statements, plus different destination/channel rules, must be reconciled rather than silently choosing one preset.
- **Launch state:** `verification_status = conflict`; `launch_enabled = false`; no crop or background-replacement operation is enabled for a generic Schengen record. A launch record needs the destination consulate's current official channel requirements and all required fields.
- **Sources, last checked 2026-12-28:**
  - https://home-affairs.ec.europa.eu/policies/schengen/schengen-visas/applying-schengen-visa_en
  - https://france-visas.gouv.fr/documents/d/france-visas/iso_iec_fv_visa_photograph_requirements_en
  - https://france-visas.gouv.fr/documents/d/france-visas/iso_iec_normes_photos_fr
  - Indexed Commission ICAO PDF (direct fetch failed): https://home-affairs.ec.europa.eu/system/files/2016-12/icao_photograph_guidelines_en.pdf

#### CN-01 — `china-visa-cameroon` — China visa route through the Chinese Embassy in Cameroon

- **Country/category:** China / visa application through the Chinese Embassy in Cameroon; this is not a Chinese passport or travel-document specification.
- **Current Cameroon visa page:** updated 12 June 2026, it requests the visa application form and two recent, front-facing, colour, white-background, bare-head passport photos. Its submission instructions describe one photo within six months, bare-head, white background, colour, “1.5寸” (1.5-inch), with no accessories. The page does not supply a complete pixel/file-size/head-geometry specification, so those values remain `unknown`.
- **Older visa-photo source:** the Chinese Embassy in Australia page dated 23 November 2016 states 48×33 mm, head width 15–22 mm, head height 28–33 mm, photo taken within six months, neutral expression, eyes open/lips closed/ears visible, white or close-to-white background without an edge frame, and glossy photo paper.
- **Further category conflict:** the official Cameroon Chinese passport/travel-document guidance indexed for 2021 uses 48×33 mm but gives head width 21–24 mm and head length 28–33 mm. That is a different document category and must not be used to fill the foreign-visa record; its direct page retrieval also remains a verification task.
- **Launch state:** `verification_status = conflict`; `launch_enabled = false`. Do not choose between the old head-width ranges, convert “1.5寸” into an assumed exact size, or enable editing/cropping from these observations.
- **Sources, last checked 2026-12-28:**
  - https://cm.china-embassy.gov.cn/lqfw/lszj/fhqz/202305/t20230511_11075268.htm (updated 12 June 2026)
  - https://au.china-embassy.gov.cn/eng/lsfw_12/vc/201611/t20161123_1002346.htm (dated 2016)
  - Indexed Cameroon passport/travel-document observation (different category; direct retrieval pending): http://cm.china-embassy.gov.cn/chn/lqfw/lszj/hzlxz/202106/t20210629_9083285.htm

#### IN-01 — `india-regular-visa` — India regular-visa digital photograph

- **Country/category:** India / regular visa through Indian Visa Online; keep separate from eVisa.
- **Observed requirements:** the official regular-visa instruction page states JPEG, minimum 10 KB and maximum 300 KB, equal height and width, full face/front view/eyes open, centered full head from hair to chin, plain light-coloured or white background, and no shadows or borders. It states head size 25–35 mm.
- **Incomplete field:** the retrieved eye-height sentence is truncated (“between 1-1/8 inches to 1-3.”), so `eye_line` is `unknown`; do not repair it by guessing. The older `VSS_IMAGE.pdf` contains 350×350–1000×1000 px but old 2013 examples and must not be mixed into this record without current-source verification.
- **Launch state:** `verification_status = draft`; `launch_enabled = false`; complete the eye-line and channel requirements and directly recheck the current instructions before any crop/export.
- **Sources, last checked 2026-12-28:** https://indianvisaonline.gov.in/visa/instruction.html ; historical reference only: https://indianvisaonline.gov.in/visa/VSS_IMAGE.pdf

#### IN-02 — `india-evisa` — India eVisa digital photograph

- **Country/category:** India / eVisa upload; do not inherit the regular-visa file-size limit or eye-line rule.
- **Indexed official guidance observation:** JPEG, minimum 10 KB and maximum 1 MB, equal height/width, full face/front view/eyes open/without spectacles, centered full head from hair to chin, plain light-coloured or white background, and no shadows or borders. Direct retrieval of the eVisa instructions did not expose a complete current instruction page, so this is not launch verification.
- **Launch state:** `verification_status = draft`; `launch_enabled = false`; directly retrieve and reconcile the current eVisa instructions, including the distinction between 1 MB eVisa and 300 KB regular-visa limits.
- **Sources, last checked 2026-12-28:** https://indianvisaonline.gov.in/evisa/tvoa.html (indexed excerpt; direct fetch incomplete)

#### NG-01 — `nigeria-passport-photo` — Nigerian passport photo compliance page

- **Country/category:** Nigeria / passport photo upload; this is not evidence of a visa-category specification.
- **Observed requirements:** the official passport image-compliance page says image size less than 2 MB and “resolution should be 600x800 px,” with a white background, hair clear of face/ears, no headphones/masks, and proper lighting. It also mentions ICAO relaxation for children under five.
- **Ambiguity:** the page does not make clear whether 600×800 is an exact requirement or a minimum/resolution target. Do not silently turn it into exact dimensions or a visa rule.
- **Launch state:** `verification_status = draft`; `launch_enabled = false`; clarify dimensions and the applicable application channel before implementation.
- **Sources, last checked 2026-12-28:** https://passport.immigration.gov.ng/image-compliance

#### NG-02 — `nigeria-evisa` — Nigeria eVisa photo channel

- **Country/category:** Nigeria / eVisa; the portal currently exposes a login step and no public numeric photo specification in the fetched landing page.
- **Research observation:** the indexed April 2026 Nigerian Immigration Service service-level document mentions passport-size photos for visa categories and, for some categories, recent clear photos with white backgrounds. Direct PDF retrieval failed, and the eVisa landing page did not provide a complete upload specification. No dimensions, file format, size limit, or permitted edit operation is established here.
- **Launch state:** `verification_status = draft`; `launch_enabled = false`; obtain the current category-specific official instructions before creating a preset.
- **Sources, last checked 2026-12-28:** https://evisa.immigration.gov.ng/ ; indexed service-level document (direct fetch failed): https://immigration.gov.ng/wp-content/uploads/2026/04/SERVICE-LEVEL-AGREEMENT-2026_.pdf

### 4.4 Separate categories and worldwide research queue

The following require separate records and source review. They must not be copied from visa or PR records:

- **USA passport:** official passport guidance is separate and currently emphasizes original, unedited photos and prohibits filters/digital changes/AI for the relevant passport workflow. Online renewal has separate digital requirements. Research URL: https://travel.state.gov/en/passports/apply/help/photos.html
- **Canada passport:** official passport guidance is separate from PR and visitor visa. It includes commercial/professional/unaltered requirements and different online-renewal digital rules. The paper and online-renewal channels are published as separate reference-only records; neither permits ApplyKit editing. Research URL: https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html
- **Canada International Experience Canada work permit:** the official IEC page has its own digital-photo requirements, including at least 35×45 mm and at least 420×540 pixels, JPEG/JPEG2000, and an ideal 240 kB with a 60 kB minimum. It is published as a reference-only record because the page does not expressly authorize third-party cropping/resizing. Do not merge it with the visitor-visa record. Research URL: https://www.canada.ca/en/immigration-refugees-citizenship/services/work-canada/iec/apply-work-permit.html
- **All other countries worldwide:** they remain in scope for the Passport Photo crop tool. UK, Schengen/EU, China, India, and Nigeria are priority research items, not a limit on coverage. Research observations for those items are recorded above with draft/conflict states. No additional public spec page, crop, or export is enabled until its official source research and required fields are complete; any expressly approved conflicted record must remain reference-only as described in §4.2.

## 5. Passport Maker UX and compliance state machine

1. A country/category-specific SEO page can preselect a spec, but the tool always allows changing both selections.
2. Upload is always available. The user may upload before selecting country/category.
3. The country selector includes the complete worldwide country reference. Country selection populates only launch-enabled categories for that country, clearly labelling reference-only records; countries without a verified editable category cannot be cropped.
4. Crop is disabled until a photo, country, and verified editable category are selected. Its label includes the selected category and dimensions when known, without inventing an exact size for a minimum-only spec.
5. The live guide shows aspect ratio, head-size target, and eye-line where verified. Face detection is optional and on-device; manual drag/pinch/zoom remains available if detection fails or is not licensed/available.
6. Checks warn about low resolution, head size, and other measurable issues. The checklist clearly separates things software cannot judge: expression, glasses, shadows, clothing, recency, and originality.
7. Background colour is locked to the verified requirement in Passport mode. The general Background Remover may offer transparent, white, off-white, red, blue, and custom colours.
8. Full downloads produce, where permitted: an exact-pixel digital file and a printable cut-out sheet with millimetre dimensions/crop marks. Filenames are derived from the spec slug and dimensions, for example `canada-visitor-visa-min-35x45mm.jpg` only after the exact output dimensions are known; never use a misleading exact-size filename for a minimum-only spec.
9. Strict/reference-only records never display a success message implying government acceptance. The success screen may cross-sell CV, cover letter, PDF compression, and saved profiles only after the permitted download flow.

### Core components

- `PhotoSpecCatalog` and dependent `CountrySelect` / `CategorySelect`
- `PhotoUpload` with local object URLs and cleanup
- `CropGuide` with manual controls and optional face detection
- `ComplianceChecklist` driven by spec operation flags
- `PreviewPaywall` with useful watermarked/low-resolution preview
- `DownloadPack` with exact export validation
- `CreditBalance` and `EntitlementBadge`
- `AdminHostingDashboard`

## 6. Browser-local processing and privacy

- Use Canvas for crop, resize, exact-pixel output, colour backgrounds, compression, and print-sheet layout.
- Use pdf-lib for PDF/image composition and the planned PDF operations.
- Use Tesseract.js only for the later OCR phase, in-browser.
- Background removal and face detection must run on-device after the Phase 0 model spike. Model assets must be versioned, pinned, cached, and measured for download size.
- Never send source photos, PDFs, CV profile contents, or generated documents to a processing server. Supabase stores account/profile/credit data only with account and consent.
- Do not put sensitive files in analytics events, logs, error reports, or payment webhooks.
- Revoke temporary object URLs and release large canvases/workers after use. Provide a manual fallback for detection and a clear error state for unsupported devices.
- Model/runtime telemetry, if any, requires informed consent and must not include image content. The MediaPipe repository notes that its Tasks APIs can send performance/utilization metrics to Google; this must be reviewed and disabled or disclosed before use where required.

## 7. Data model and security

### 7.1 Supabase tables

| Table | Purpose and important fields |
| --- | --- |
| `profiles` | Supabase auth user ID, display name, CV/profile JSON, consent timestamps, created/updated timestamps |
| `countries` | Complete worldwide ISO 3166-1 alpha-2 country/territory reference: code, display name, catalog status; public read |
| `photo_specs` | Catalog fields in §4.1; admin-controlled writes, public read only for launch-enabled verified or explicitly reference-only conflict records |
| `photo_spec_sources` | Source observations, checked dates, excerpts, and conflict history |
| `credit_balances` | One row per user, current integer credit balance, updated timestamp |
| `credit_ledger` | Immutable entries: user ID, delta, resulting balance, entry type, reference type/ID, idempotency key, created timestamp |
| `credit_products` | Product SKU, credit quantity, price/currency, active/sandbox flags, product type, pass type, interval, and provider price ID |
| `purchases` | Provider/customer/reference IDs, SKU, amount/currency, status, idempotency key, checkout session, and fulfillment timestamps; no card data |
| `payment_events` | Provider-scoped unique event ID, safe audit metadata, purchase/subscription reference; raw webhook bodies and card data are never stored |
| `subscriptions` | User/purchase link, provider subscription ID, pass type, status, period, and cancel-at-period-end state |
| `entitlements` | User ID, product/pass type, start/end dates where applicable, purchase link, and status; pass expiry never expires ordinary credits |
| `downloads` | User ID, spec/tool, preview/full status, credit reservation/consumption reference, timestamps |
| `application_bundle_reservations` | Parent idempotency/status row linking exactly two child CV and cover-letter download reservations for atomic bundle completion/release |
| `credit_snapshots` | Admin-entered hosting actuals and estimates, period, notes, entered-by, created timestamp |
| `admins` | Admin user IDs/roles; RLS-only administration, not a public role claim supplied by the client |

Application tracker and Seller Studio records are added in their later phases.

### 7.2 RLS and mutation rules

- Users can read/update only their own profile and read their own balances, ledger, purchases, entitlements, subscriptions, and downloads. Payment events are service-role-only audit records.
- Users cannot directly insert, update, or delete ledger entries or arbitrarily increase balances.
- Balance changes occur in one database transaction through a trusted server/webhook path using the service role. The client never supplies a trusted balance delta.
- The generic payment webhook verifies a raw-body HMAC signature, uses provider event IDs/idempotency keys, and processes each event once. Sandbox actions use the same trusted SQL functions with stable test event IDs; browsers cannot execute fulfillment functions or supply trusted balance deltas.
- A download reserves/consumes credits atomically; failed or cancelled downloads are reversed with explicit ledger entries. A combined bundle atomically reserves both child documents and writes two separate ledger entries when credits are due; its completion and release operate on both children together. Refunds also create explicit entries rather than editing history.
- `credit_snapshots` and admin configuration are admin read/write only. Public visitors never see the admin dashboard.
- `admins.role = 'owner'` is the highest privilege. Only the owner can grant or change admin roles; admins can read admin rows but cannot manage roles. Owner test access does not bypass official-source launch rules, model approval, production payments, deployment credits, or production MVP approval.
- The worldwide `countries` reference is publicly readable; catalog writes are admin-only. Static spec data may be public only when verified and launch-enabled. Draft/conflict records are not exposed through a public API.

## 8. Payments, credits, and preview monetization

### 8.1 Product hypotheses — not final prices

- Free, useful watermarked/low-resolution preview with unlimited tries; full download requires a credit or an active entitled pass.
- Hypothesis: one full photo download = one credit at approximately **$4.99**.
- Hypothesis: a four-credit pack at approximately **$9.99**.
- Ordinary credits **never expire**.
- No first-download-free or bundle-discount experiment is enabled; the approved per-document and two-document bundle charges are the current rule.
- Hypothesis: 30-day Job-Search Pass at approximately **$9.99**, unlocking Job Hunt and document tools during an episodic search. Pass expiry is separate from permanent credits.
- Seller Pro later: hypothesis **$19–24/month**.
- A $9/month consumer subscription is considered only after retention data proves it is needed.
- Free/generous PDF utilities, compressor, and other zero-marginal-cost tools drive traffic and email capture.

### 8.2 Payment processor gate

- Evaluate a merchant-of-record provider in the Paddle/Lemon Squeezy class; do not assume eligibility from Cameroon.
- **Paddle research (last checked 2026-12-28):** the official supported-countries document lists `CM` / Cameroon with USD and inclusive tax, and Cameroon is not in its unsupported-country table. This is customer-market/platform support, not proof that a Cameroon business account, payout, or checkout will be approved. The official go-live checklist still requires a separate live account and business/identity/domain verification, and the countries API notes that platform support does not describe account settings.
  - https://developer.paddle.com/concepts/sell/supported-countries-locales.md
  - https://developer.paddle.com/api-reference/countries/
  - https://developer.paddle.com/build/onboarding/set-up-checklist
  - https://www.paddle.com/help/legal/sanctions/which-countries-are-supported-by-paddle
- **Stripe Managed Payments research (last checked 2026-12-28):** the official eligibility page lists supported business locations in Canada/US, named European countries, and Australia/Hong Kong/Japan/Singapore; Cameroon is not listed. It also requires direct integrations, eligible digital products, rights to distribute, and fully automated delivery. No Cameroon business-location path is established by this research; do not select it as the launch fallback without provider confirmation.
  - https://docs.stripe.com/payments/managed-payments/eligibility
  - https://stripe.com/managed-payments/pricing
- **Lemon Squeezy research (last checked 2026-12-28):** the official page says new sign-ups are closed and existing businesses stop processing transactions on 31 March 2027. Its supported-countries page lists bank-payout countries and does not list Cameroon; it says PayPal payouts are supported in 200+ countries/regions and instructs users not listed by PayPal or the bank-payout list not to use the service. It is not a new-signup option for this launch, and no migration is authorized.
  - https://www.lemonsqueezy.com/
  - https://docs.lemonsqueezy.com/help/getting-started/supported-countries
- **Decision status:** provider research is recorded, but no payment account, production checkout, KYC submission, or PayPal fallback has been created or approved. The local `/billing` sandbox path is implemented for zero-price testing and purchase management; it is not a live processor integration. Start approval/KYC only through the separately approved founder path and verify actual eligibility, supported countries, payout method, tax handling, and webhook capabilities.
- Decide whether a PayPal fallback is needed. Never store card data in ApplyKit or Supabase.
- The processor decision determines whether the tiny stateless webhook is a Next.js/Netlify route or a Supabase function. Choose the cheapest simplest option after approval; no server-side image/PDF processing is allowed.

### 8.3 Credit ledger rules

- One credit represents one full photo download unless the approved product catalog says otherwise.
- Purchases create a positive ledger entry only after a verified successful provider event.
- Full-download consumption creates a negative entry and a download reference; preview attempts create no charge.
- Idempotency keys prevent duplicate webhook events and duplicate download consumption.
- Refunds, failed downloads, and manual adjustments create compensating entries; balances are never edited to hide history.
- Passes and credits are separate entitlement types so a 30-day pass does not make permanent credits expire.

## 9. Hosting budget and admin dashboard

### 9.1 Shared Netlify pool

ApplyKit uses the same Netlify account/team as MarketLift, with a separate site and Supabase project. Do not create a second account/team to reset or duplicate the free pool.

One config object per codebase must contain the pool size, prices, slices, caps, and reset-anchor day. The initial config values are:

```text
team pool: 300 credits/month (Free; 1,000 after an approved upgrade)
shared reserve: 30 credits
MarketLift internal slice: 170 credits
ApplyKit internal slice: 100 credits
production deploy: 15 credits each
bandwidth: 20 credits/GB
requests: 2 credits/10,000 requests
compute: 10 credits/GB-hour
ApplyKit planned caps: 3 production deploys, 2 GB bandwidth,
  50,000 requests, 0.5 GB-hour compute per month
```

Netlify reports team totals, not reliable per-site splits. ApplyKit slice numbers are internal estimates, never presented as Netlify actuals. Unused slice borrowing requires actual headroom and an intact reserve, with MarketLift priority.

Threshold guidance:

- **50%:** tighten/batch deploys.
- **75%:** emergency deploys only; non-essential merges are frozen.
- **Approaching 100%:** freeze production deploys; reserve is for critical fixes/security only.
- **100%:** Netlify may pause all team sites until reset.

The reset anchor is the team creation day and must be supplied/verified from Netlify; it is not known in this repository. Launch just after a monthly reset after checking actual usage.

### 9.2 `/admin/hosting`

The dashboard is admin-only, mobile-friendly, and shows:

- team credits used/pool size, remaining credits, reset date, and days to reset;
- typed team actuals from Netlify Billing → Usage for production deploys, bandwidth, requests, and compute;
- internal MarketLift/ApplyKit/reserve slices with used-estimate versus slice and traffic lights;
- a deploy estimator with inputs for planned deploys and traffic forecasts;
- threshold guidance and a clear “last updated by/date” label;
- a warning that Netlify team actuals cannot provide exact per-site splits.

The MVP uses identical manual monthly snapshots in each site's separate Supabase project. Because that can diverge, Phase 0 must record a founder decision on a single shared snapshot source versus accepting manual duplication. Do not fake per-site precision or automatically sync without approval. The implemented ApplyKit control center currently provides manual snapshot entry and admin data views; live Netlify actuals, reset countdown, and estimator require Netlify access and remain pending.

### 9.3 Deploy discipline

- Development/testing uses branch deploys/Deploy Previews; deploy credits are zero, but preview traffic still counts.
- Keep previews unlisted/noindex.
- Batch production releases. Estimate 15 credits per production deploy plus bandwidth/request/compute forecasts before every merge to `main`.
- Check `/admin/hosting` and actual Netlify Billing → Usage before a production merge; report projected total and remaining to the founder.
- Never push directly to `main`, and never merge to `main` just to test. Branch → PR → preview test/approval → one merge → confirm production.
- ApplyKit's internal cap is three production deploys/month unless the founder approves more.
- A genuine outage/security fix may be expedited only after stating the credit cost when possible.

### 9.4 Supabase organization and Free-tier constraints

- Use the same Supabase login and the same existing organization as MarketLift. Create only a separate ApplyKit project inside that organization. The ApplyKit project was created on 2026-12-28 in `us-west-2` as the second active Free project; paused projects do not count.
- Do not create a second Supabase account or organization for extra free quota. The two-active-Free-project entitlement is counted across all organizations where the founder is Owner/Admin.
- There are no Supabase deploy credits. The branch → PR → merge workflow is unchanged and free. Do not rely on Supabase preview branches on Free because branch usage is billed per hour; test through Netlify Deploy Previews with the ApplyKit project marked as test data, and apply migrations from Git.
- Watch organization-pooled quotas: two active Free projects, **5 GB egress/month shared across both projects**, and **500 MB database per project**. Check organization usage monthly.
- ApplyKit stores only auth/profile, credit-ledger, and admin snapshot data. Never store user photos in Supabase; photos are processed locally in the browser.
- Free projects can pause after approximately one week of inactivity. Restore ApplyKit before testing or launch.
- Plans cannot be mixed within one organization. If ApplyKit alone ever needs paid features, evaluate transferring its project to a separate organization instead of upgrading the whole organization, which would also bill MarketLift. This paid-feature option does not authorize another organization for free quota.
- **Current status:** ApplyKit project ref `gfvehtbijnxaosbyplqr` is active in the existing organization. The initial schema, 249-country seed, owner-role/founder-owner migrations, payment-management migration, provider-checkout migration, and pricing/ledger/fulfillment migration are applied to ApplyKit only. Netlify is unavailable as a connected connector or CLI in the current sandbox, so no Netlify Deploy Preview has been created.

## 10. Background-removal model spike

### 10.1 License/provenance screen completed in this Phase 0 draft

- **RMBG-2.0 and RMBG-3.0:** the official BRIA repository carries a Creative Commons Attribution–NonCommercial 4.0 license and states that commercial use requires a separate agreement. They are excluded from self-hosted commercial MVP weights. A paid BRIA API/license is a separate founder-budget decision and would conflict with the zero-per-use-API-cost goal unless explicitly approved.
  - https://github.com/Bria-AI/RMBG-3.0
  - https://github.com/Bria-AI/RMBG-3.0/blob/dev/LICENSE
- **MediaPipe:** the official repository has an Apache-2.0 license. Repository licensing alone is not enough to approve every model artifact or converted weight; the exact model card, artifact, conversion source, and notices must be recorded before shipping.
  - https://github.com/google-ai-edge/mediapipe
  - https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE
- **U-2-Net:** the official repository has an Apache-2.0 license. The exact weight/conversion provenance and training-data terms still need review; do not assume that a third-party ONNX conversion inherits a license automatically.
  - https://github.com/xuebinqin/U-2-Net
  - https://github.com/xuebinqin/U-2-Net/blob/master/LICENSE

### 10.2 Options to evaluate

| Option | Potential benefit | Required caution |
| --- | --- | --- |
| MediaPipe person/selfie segmentation | Small, on-device, person-focused; useful for passport portraits | Not proven for products, pets, logos, hair/fur, glass, or multiple subjects; verify model-specific license and telemetry |
| U-2-Net / u2netp or a properly licensed general model | General salient-object approach; potential product/pet coverage | Quality on hair/fur/glass/multiple subjects and model/conversion provenance must be tested; full-size models can be too large for free hosting |
| Paid BRIA API or commercial weights license | Potentially stronger commercial quality | Per-use API cost and licence budget conflict with the core cost target; founder approval required |

### 10.3 Quality spike protocol and status

Before selecting a model, test founder-supplied or properly licensed samples of a person, product, pet, and logo, including hair/fur, glass, multiple subjects, low light, EXIF-rotated phone photos, and high-resolution images. Measure subject retention, edge errors, false background retention, latency, memory, output alpha quality, model/runtime download bytes, and offline/cache behavior on a mid-range Android phone and iPhone.

**Status:** license screen and GitHub artifact-metadata inspection are documented below; the quality benchmark has **not been run** because no approved model artifact and representative test set have been selected. No background-removal model is approved for MVP yet. The spike must produce a report with exact artifact URLs/revisions, SHA-256 hashes, licenses/notices, quality results, and bandwidth estimates before a model is chosen.

Artifact observations, last checked 2026-12-28 (metadata only, not model approval):

- rembg's official `v0.0.0` / “Models” release exposes `u2netp.onnx` as asset ID `85857953`, size **4,574,861 bytes**, at https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx (API asset: https://api.github.com/repos/danielgatis/rembg/releases/assets/85857953). rembg's source records expected MD5 `8e83ca70e441ab06c318d82300c84806` and a 320×320 ONNX Runtime input path. Direct urllib and curl download attempts failed with TLS EOF after the release-asset redirect, so the file was not downloaded, its MD5/SHA-256 was not verified, and no inference, latency, memory, or bandwidth benchmark ran. rembg's repository `LICENSE.txt` is MIT for the software; that does not by itself establish the weight or training-data license.
- The U-2-Net repository's GitHub contents include checked-in result images under `test_data/u2netp_results` and `test_data/u2net_results`; these are result artifacts, not weights or proof of an ONNX conversion. Its inspected `saved_models/face_detection_cv2` directory contains a Haar cascade XML, not model weights. The repository `/releases/latest` request returned 404. Weight/conversion provenance and training-data terms remain unresolved.
- These observations do not waive the requirement to verify the exact artifact, license/notices, representative quality, and total runtime/WASM bandwidth before selection.

Bandwidth estimate for planning:

```text
credits = monthly_users × model_MB / 1000 × 20 credits/GB
```

Include runtime/WASM bytes and cache behavior in the estimate, not just the model file.

## 11. Phase 0 deliverables and open decisions

| Item | Current state |
| --- | --- |
| Detailed BUILD_SPEC | Approved with the worldwide passport-photo coverage update; Phase 0 execution gates remain |
| Local MVP scaffold | Authorized on 2026-12-28 for the current branch only; Next.js image/PDF/CV tools and local catalog safeguards are implemented, with no deployment or production billing |
| Supabase project/admin | Separate ApplyKit Free project created in the existing organization; seven Git migrations applied; founder owner trigger awaits a real confirmed ApplyKit auth user; Netlify preview unavailable in this sandbox |
| Domain | `applykit.ymlux.shop` selected and confirmed owned by founder; DNS configuration and trademark clearance remain launch checks |
| Official photo specs | US/Canada research plus UK, Schengen/EU, China, India, and Nigeria observations recorded above; every additional country/category still needs complete official verification and conflict resolution before it can be launch-enabled |
| Model quality/license spike | License screen and GitHub artifact metadata documented; artifact download/quality benchmark and final model decision pending |
| Payment processor | Paddle/Stripe/Lemon Squeezy eligibility research recorded; founder-approved eligibility/KYC path, webhook choice, and PayPal fallback pending |
| Hosting actuals/reset anchor | Founder must enter Netlify Billing → Usage actuals and verify the team reset date |
| Snapshot synchronization | Founder decision pending; MVP default is identical manual entry in both projects |
| Pricing/free-download test | Hypotheses only; founder approval required |

The architecture, owned domain, and worldwide passport-photo scope are approved. The following execution decisions remain:

1. Choose the payment processor eligibility/KYC path and any PayPal fallback.
2. Set the research priority for additional countries (Nigeria/UK priority?) without narrowing the worldwide coverage requirement.
3. Keep the approved credit pricing and pack sizes unless the founder explicitly revises them; do not reintroduce a first-download-free or bundle discount.
4. Choose the background-removal option only after the quality/license spike.
5. Approve reference-only behavior for strict professional/unaltered categories.
6. Decide how hosting snapshots are shared or whether manual duplication is acceptable.

## 12. Phased implementation plan

### Phase 0 — before scaffolding

1. Record the founder's approval of this BUILD_SPEC with the worldwide passport-photo coverage update.
2. Complete official-source research and resolve every conflict/unknown required for launch records; maintain the worldwide catalog and verify each country/category before enabling it.
3. Complete the model quality/license spike and report exact artifacts, licenses, quality, and bandwidth.
4. Verify DNS/custom-domain setup and complete trademark clearance; do not purchase a domain.
5. Start/verify payment processor eligibility and KYC from Cameroon; choose webhook topology.
6. Enter hosting actuals, verify reset anchor, and decide snapshot synchronization.
7. Approve the production MVP only after these gates are addressed or explicitly accepted by the founder. The local-only scaffold decision above does not waive this production gate.

### Phase 1 MVP — after approval

- Scaffold the separate Next.js/Supabase/Netlify project. The local Next.js scaffold and separate ApplyKit Supabase project are authorized; any Netlify hosted project or deploy still requires its own approval.
- Accounts, profiles, static spec pages, Passport Maker with the worldwide country reference/catalog and crop enabled only for verified launch categories, Background Remover after model approval, image-to-PDF, PDF merge/split/compress, image compressor/converter, CV Maker, Cover Letter Maker, credits, Job-Search Pass payments, and SEO landing pages. USA/Canada are first research records, not a scope limit.
- Ship `/admin/hosting` and the credit ledger.
- Test the complete mobile upload → crop → preview → paid download journey.

### Phase 2

- Continue worldwide country/category research and enable additional countries as their complete official specs are verified. UK, Schengen/EU, China, India, and Nigeria are priority research items, not the full scope.
- PDF to Word/images/text, OCR, ATS checker, Seller Studio batch/mockups/listing packs.

### Phase 3

- Application tracker, PDF protect/sign, Brand Kit, and possible API.

The original estimate of 3–6 weeks part-time to the Phase 1 MVP is a planning hypothesis, not a committed deadline.

## 13. Acceptance tests

- **Catalog correctness:** the worldwide country reference is complete; dependent country/category options match verified records; no cross-country category leakage; unverified countries cannot be cropped or exported; conflicted records cannot publish.
- **Export correctness:** automated tests verify exact pixel dimensions, aspect ratio, format, file-size limit, colour space where specified, and print-sheet millimetre dimensions/crop marks.
- **Unit handling:** tests explicitly cover the source's kB/MB wording and the selected byte conversion; no silent KB/KiB ambiguity.
- **Compliance:** strict professional/original/unaltered records cannot enable background replacement or claim acceptance; every public spec page has source URL, checked date, and disclaimer.
- **Monetization:** preview is genuinely useful and free; full download is gated; credits never expire; concurrent downloads and repeated webhooks cannot create negative balances or duplicate credits.
- **Privacy:** network tests show source files are not uploaded for processing; profile data is saved only with account/consent.
- **Licensing:** no RMBG-2.0 weights, no unapproved model artifacts, no AI text generation in core, and no unlicensed stock media.
- **Mobile E2E:** upload → select options → crop/guide → preview → pay/entitle → digital/print download works on a phone viewport.
- **Hosting dashboard:** mobile admin view shows pool remaining, reset countdown, estimated slices, deploy safety, and last-updated metadata; it is never publicly visible.

## 14. Economics and ad-test plan

- Planning cash to first verdict: approximately **$350–800**, including a **$300–600** diagnostic ad test. The owned domain removes the initial dedicated-domain purchase from this estimate; DNS/trademark work may still have costs.
- Use free tiers only with the shared Netlify budget and Supabase discipline. Estimate credits before every major production deploy.
- Mockup assets start with self-made/licensed material; any later licensed asset library is budgeted separately.
- The estimated ~90% gross margin before payment fees/ads is a hypothesis, not a guarantee. CAC versus LTV and founder time are the main constraints.
- Weeks 1–3 of ads are diagnostics, not scale. Measure CPC, cost per activated user, preview-to-paid-download conversion, and results by segment (passport, CV, PDF).
- Prioritize high-intent searches such as “DV lottery photo 600x600” and country/category-specific photo queries, while keeping claims within verified specs.
- Scale only segments with acceptable CAC/LTV on ApplyKit's own data. Do not treat preview traffic as free hosting usage.

## 15. Founder decision and remaining gates

- **2026-12-28:** The founder approved this specification with the sole update that the Passport Photo crop tool covers **all countries worldwide**, not just the USA and Canada.
- The owned `applykit.ymlux.shop` domain, route/data/payment/credit architecture, and conservative handling of strict photo categories and unresolved source conflicts are approved as documented.
- Remaining Phase 0 execution gates are official-source conflict resolution, the model quality/license benchmark, payment/KYC, DNS/trademark checks, Supabase owner bootstrap and Netlify preview/quota checks, hosting actuals/reset/snapshot decisions, pricing choices, and explicit production MVP approval.

This specification update does not itself authorize production MVP scaffolding, a production deploy, a domain purchase, a payment account, or any MarketLift change. The separate 2026-12-28 decisions authorize only the local Next.js scaffold and the separate ApplyKit Supabase project described above.
