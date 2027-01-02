# One Page Day — Gumroad product (v1.0)

A printable planner bundle for busy, overwhelmed adults (ADHD-shaped brains included
in the design brief, not claimed as a treatment). Four undated pages, one tracker, one
example week, one 15-minute setup guide. A4 and US Letter, fillable *and* printable PDF,
open formats, no subscription, no app required.

This folder is the product's source and its storefront copy. Nothing here is imported by
the ApplyKit Next.js app; the only shared thing is the repo.

## Layout of this folder

```
build/            how the files are made (Python, reportlab + PyMuPDF + Pillow)
  kit.py            page geometry, palette, text/rule/field primitives
  pages.py          the four planner pages
  guide.py          the 15-minute setup guide (platypus flow, A4 + Letter)
  tracker.py        CSV + XLSX (dropdowns, menu bank, read-me sheet)
  content.py        ALL customer-facing copy in one place  <- edit here
  examples.py       the worked example week (deliberately incomplete)
  poster.py         Gumroad cover + preview images, built from the real pages
  shots.py          PDF -> PNG for visual review and for poster.py
  verify.py         build checks + claims/tone lint (run before uploading)
  build.sh          one command: build + verify (--shots also refreshes images)
  fonts/            Liberation Sans (SIL/OFL-style licence, see LICENSE-Liberation.txt)
dist/             the shippable bundle (generated, gitignored)
release/          OnePageDay-v1.0.zip - the exact file to upload to Gumroad (tracked)
preview/          PNG renders of every page (generated, gitignored)
marketing/
  gumroad-listing.md          paste-ready listing, price, FAQ, launch checklist
  positioning-and-pricing.md  audience, competitive map, Gumroad net economics, v1.1 plan
  img/                        cover + 5 preview images (generated)
```

## Rebuild

```bash
cd products/one-page-day/build
./build.sh --shots          # installs deps into ../../../.pylibs on first run
```

Then upload `release/OnePageDay-v1.0.zip` (a copy of `dist/OnePageDay-v1.0.zip`)
and the images in `marketing/img/`.

`verify.py` is the gate. It checks page sizes against both paper codes, that every
form field sits inside the printable area and does not overlap another field, that
field names are unique per document, that the tracker files and the example rows have
one header per column, and it lints every string - in the source, in the rendered PDFs
and in the storefront copy - for medical claims, hype, and guilt/streak language. It
currently passes with 0 failures and 0 warnings.

## Before the first upload

1. `build/content.py` → set `BRAND_SITE` and `BRAND_EMAIL` to the real domain, rebuild.
2. Print one A4 sheet and one US Letter sheet, then **fill one page on a phone**. Two
   checks that a screen cannot make for you.
3. Read `marketing/gumroad-listing.md`: the FAQ currently promises the phase-2 local-first
   companion app to every buyer of v1 for free. That is a commitment - keep it or soften
   the wording before publishing (see `marketing/positioning-and-pricing.md` §4).

## Design constraints worth keeping

- **Undated, always.** No dated variant becomes the main file; a dated extra can exist in
  an "optional" subfolder. The undated page is what makes a missed day cost nothing.
- **Three boxes maximum.** A fourth box turns a list into a queue.
- **Low ink.** Hairlines and small tints only - it has to look right off a cheap mono laser.
- **No scores, no streaks, nothing that grades the user.** Same rule in the CSV and the XLSX.
- **Plain formats.** PDF with standard AcroForm fields and UTF-8 CSV. No proprietary wrapper.
- **No medical claims, anywhere.** "ADHD" may describe who it is for, never what it does.
- **Liberation Sans, embedded, licence kept** in `build/fonts/`. Form fields themselves use
  Helvetica, because ReportLab restricts AcroForm appearance fonts to the standard 14 and
  Helvetica is metrically identical, so typed text still lands on the printed rules.
