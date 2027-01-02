# One Page Day — positioning, pricing, and what to do after launch

Internal memo. v1.0, 2026-01-02.

---

## 1. The problem, in the customer's words

> "I have rebuilt my Notion workspace four times this year and I still don't use it."
> "Every planner I buy works for nine days and then the blank dated pages make me feel sick."
> "I don't need more systems. I need to know the three things and then get on with it."
> "I downloaded 40 free printables and printed none of them because setup was the project."

Four distinct failure modes, and each one is a competitor:

| failure | what it kills | how v1 answers |
|---|---|---|
| **Overwhelm** — the template has 30 fields | never opened | three boxes, one page, no optional sections that read as required |
| **Setup friction** — you have to build it before using it | abandoned in week 1 | 15-minute guide, one-time, "print four sheets and stop" |
| **Lock-in** — Notion/app, account, subscription, sync | you lose it when they change pricing | PDF + CSV, offline forever, no account |
| **Shame** — dated pages and streaks turn a missed day into evidence | abandoned in week 2 | undated, no scores, the example week has a blank Wednesday |

The last row is the one nobody else attacks, and it is the reason people
re-buy planners. Position the product as **the planner that cannot be missed**,
not as a productivity system.

## 2. Positioning statement

> For busy, overwhelmed adults who keep abandoning planners — including adults with
> adults with ADHD included in the audience, not as a claim — **One Page Day** is four undated
> printable pages that
> get the day out of your head and down to three things. Unlike app-based systems and
> dated planners, it has nothing to configure, nothing to subscribe to, and no blank
> box with a date next to it, so a missed week costs you nothing.

Audience, ranked for v1:
1. People who search **"adhd planner printable"** / **"dopamine menu"** (high intent, underserved by anything calm).
2. People who search **"undated planner pages"** / **"brain dump template"**.
3. Ex-Notion refugees who follow productivity accounts (loud, small, converts on the lock-in angle).
4. General "I need to get organised" — biggest pool, worst conversion, do not pay for it yet.

Non-audience: habit-tracker people, bullet-journal artists, students who want a timetable. Say so in the listing; it reduces refunds and sharpens the copy.

## 3. Competitive map and the price logic

| what buyers use today | price | what it actually costs them |
|---|---|---|
| free printable from a blog | $0 | no loop, no proof it works, dead folder |
| Etsy printable bundle | $4–15 | 40 pages, none designed against each other |
| Notion template | $10–40 | requires the app, an account, and maintenance |
| paper planner (Happy, Erin Condren, Leuchtturm) | $30–90 | dated: it self-destructs on 1 January |
| planning app (Sunsama, Motion, Todoist) | $60–240/yr | subscription, and the tool *is* the procrastination |
| coaching / ADHD coaching | $100+/session | effective, unaffordable, not a thing you hold |

**$39 launch / $49 standard sits deliberately between "printable" and "planner".**

- Under ~$19 you are competing with $6 Etsy bundles and free PDFs, and buyers
  treat the file as disposable. The refund rate on cheap printables is high
  because nobody tries them.
- The honest anchor is a paper planner they will abandon in March ($40–90), plus
  a year of an app ($60–240). One Page Day is cheaper than both and cannot go out
  of date.
- The price is also the claim: "four pieces of paper" at $9 reads as a scam; at
  $49 it reads as a tool someone thought about. You are selling the loop, the
  proof (the filled example week) and the 15-minute guide, not ink on a page.

**Gumroad economics** (checked Nov 2026 against Gumroad's own pricing and help pages):
direct sales cost **10% + $0.50 plus 2.9% + $0.30 card processing**; sales to new
customers through **Discover cost a flat 30%**; Gumroad has been merchant of record
since 1 Jan 2025, so it collects and remits sales tax / VAT / GST with no extra fee.

| price | Gumroad fee | card fee | you keep | effective |
|---|---|---|---|---|
| $39 launch | $4.40 | $1.43 | **$33.17** | 14.9% |
| $49 standard | $5.40 | $1.72 | **$41.88** | 14.5% |
| $39 via Discover | $11.70 | included | **$27.30** | 30.0% |
| $49 via Discover | $14.70 | included | **$34.30** | 30.0% |

Two traps to price around:
- **The 2027-02-01 change**: for buyers outside the US/Canada, VAT/GST on new sales
  is now *included in the listed price* and comes out of your earnings (Gumroad then
  calculates its fee on the remainder). Most early buyers will be EU — a $39 list
  price to a German buyer nets roughly $27–28, not $33. Either accept it for launch,
  or raise EU-facing prices after the change lands and measure.
- **Payout**: bank payouts are free from a $100 balance; PayPal payout costs 2%.
- Refunds: Gumroad returns its fee, you lose only the card fee (~$1.43 on $39).
  Refund generously, without argument — it is cheap and it is the brand.

Revenue shapes worth knowing: **10 sales = $330 · 50 = $1.66k · 200 = $6.6k · 500 = $16.6k**
at $39; at $49, 200 sales is $8.4k. Above $20k of paid sales in a calendar month the
direct fee drops to 5% + $0.50, which is a real reason to bundle rather than discount.

## 4. What we promise and must keep

1. **"No subscription, no lock-in"** → the files must stay plain PDF/CSV. Any future
   v2 feature that requires an account breaks the core claim; keep the app additive.
2. **"Undated"** → never ship a dated variant as the main file. A dated *optional*
   extra is fine and is the most-requested tweak.
3. **The companion app is a separate purchase.** *(decided 2026-01-02)* Earlier drafts bundled
   the unbuilt app into the price of the planner, which is a liability on something that does
   not exist yet. That formulation is retired: `verify.py` rejects it in any built artefact,
   and it is gone from the listing, the guide FAQ and the storefront images. The agreed wording,
   used verbatim in `gumroad-listing.md`, `build/content.py` → `GUIDE_FAQ`, and this memo:
   > "A local-first companion app is planned as an optional upgrade. The printable/spreadsheet system is complete on its own — you'll never need a subscription to use v1. V1 buyers receive free updates to these files and early-bird pricing for the app when it launches. No release date is promised."
   What we *do* owe a v1 buyer: every future update to these files, and early-bird pricing on the
   app whenever it ships. Gumroad's version notifications deliver the first automatically.
4. **No website until there is one.** *(decided 2026-01-02)* Gumroad is the storefront. Nothing
   in the product prints a URL — no domain was registered and no invented address should ever
   ship inside a PDF a customer keeps forever. The site constant has been deleted from
   `build/content.py`; the only printed contact is "Support: support@ymlux.shop".
5. **No medical claims** → enforced by `build/verify.py`. ADHD appears as an audience,
   never as a claim; the disclaimer is printed in the guide and the listing.

## 5. v1.1 candidates (from the first 30 days of replies)

Ranked by how little they cost against the "simple" promise:
- **Dated-optional variants** of pages 02 and 04 (adds files; keep them in a subfolder called "optional").
- **A "small day" version of page 02** — one box. Cheapest possible win for the "three is still too many" complaint.
- **Blank 4-line version of page 03** for people who find the prompts noisy.
- **Weekly Reset as a two-page spread** if buyers print landscape.
- French + German translations of the guide (founder is in Grand Est; EU buyers are the majority and the copy is plain enough to translate cheaply). Do *not* machine-translate the planner pages without reading them.
- NOT for v1.1: habit dashboard, Pomodoro page, habit scores, colour versions, GoodNotes/Xodo-specific link fields (a "no links, print or type" PDF is the point — but an annotated GoodNotes-friendly export is a plausible v2 line item).

## 6. Phase 2 — local-first web companion (scope guard)

Same four pages on screen. No account. Data in the browser (IndexedDB / OPFS),
**CSV in, CSV out, PDF out**, works offline, installable. Explicit non-goals: sync,
collaboration, notifications, AI, dashboards. The moment the app needs an account or
shows a streak, it has become the thing this product exists to escape.

Price it as a separate optional upgrade, with early-bird pricing for v1 buyers — an entitlement,
never a bundle that retro-justifies the planner price.
Why it is worth doing: it converts a $39 one-off into a defensible product line,
it is the same design system already written in code (`build/pages.py`), and the
"we made the paper into an app that is still just paper" story writes itself.
Build it only after v1 has sold ~150 units, so the app is shaped by real usage
replies rather than guesses.

## 7. Metrics and kill criteria

- **Week 1**: 25 sales, refund rate < 5%, ≥ 10 replies. Zero sales with >500 visits =
  the listing, not the product.
- **Month 1**: 100 sales ($3.3k net). If under 30 sales with honest distribution, fix
  the cover/first-line of the description before touching the price.
- **Month 3**: 300 sales and ≥ 20 ratings ≥ 4.5 → fund Phase 2.
- Under 25 sales in month 1 after three distribution attempts: keep it listed at $49,
  stop promoting, no v1.1. It costs nothing to leave running.
