"""One Page Day - build verification.

Opens the generated files and checks what a customer would notice first:

  * page size + page count for every PDF, both paper codes
  * every form field sits inside the printable area and does not overlap another
  * field names are unique per document (duplicate names silently group fields)
  * the tracker CSV / XLSX / example rows all have one header per column
  * copy lint: no medical claims, no streak or shame language, no "guarantee"

Exit code 0 = ship it. Non-zero = fix it.

    PYTHONPATH=../../.pylibs python3 verify.py
"""

from __future__ import annotations

import csv
import os
import pathlib
import re
import sys

import pymupdf

import content as C

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.abspath(os.path.join(HERE, "..", "dist"))
STAGE = os.path.join(DIST, f"OnePageDay-v{C.VERSION}")
MM = 72.0 / 25.4

# keep 5mm of unprintable margin clear: most desktop printers cannot print closer
SAFE = dict(A4=dict(w=210.0, h=297.0), Letter=dict(w=215.9, h=279.4))
EDGE_MM = 4.0

# a string that declares itself a disclaimer may name the things it denies
EXEMPT = ("not medical", "no claim", "does not diagnose", "not a substitute")

FAILS, WARNS = [], []


def fail(msg):
    FAILS.append(msg)


def warn(msg):
    WARNS.append(msg)


# ----------------------------------------------------------------- pdf checks
def check_pdf(path, expect_pages, expect_size, min_fields=0):
    rel = os.path.relpath(path, STAGE)
    if not os.path.exists(path):
        fail(f"missing file: {rel}")
        return
    d = pymupdf.open(path)
    total_fields = 0
    lo, hi = expect_pages if isinstance(expect_pages, tuple) else (expect_pages, expect_pages)
    if not lo <= len(d) <= hi:
        fail(f"{rel}: {len(d)} pages, expected {lo}-{hi}")
    for i, page in enumerate(d, 1):
        want = SAFE[expect_size]
        w, h = page.rect.width / MM, page.rect.height / MM
        if abs(w - want["w"]) > 1.0 or abs(h - want["h"]) > 1.0:
            fail(f"{rel} p{i}: {w:.1f}x{h:.1f}mm, expected {want['w']}x{want['h']}")
        seen = []
        for wd in page.widgets():
            name = wd.field_name
            if not name:
                fail(f"{rel} p{i}: a widget has no field name")
            seen.append(name)
            r = wd.rect
            if r.x0 / MM < EDGE_MM or r.y0 / MM < EDGE_MM or r.x1 / MM > want["w"] - EDGE_MM \
               or r.y1 / MM > want["h"] - EDGE_MM:
                fail(f"{rel} p{i}: field {name} leaves the safe area "
                     f"({r.x0/MM:.1f},{r.y0/MM:.1f})-({r.x1/MM:.1f},{r.y1/MM:.1f})")
            if wd.field_type_string == "Text" and r.width / MM < 20:
                warn(f"{rel} p{i}: text field {name} is only {r.width/MM:.1f}mm wide")
            if r.width <= 0 or r.height <= 0:
                fail(f"{rel} p{i}: field {name} has no area")
        dupes = {n for n in seen if seen.count(n) > 1}
        if dupes:
            fail(f"{rel} p{i}: duplicate field names {sorted(dupes)}")
        total_fields += len(seen)
    if total_fields < min_fields:
        fail(f"{rel}: {total_fields} form fields, expected at least {min_fields}")
    d.close()


def check_overlap(path):
    """text fields must not sit on top of each other within a page"""
    d = pymupdf.open(path)
    rel = os.path.relpath(path, STAGE)
    for i, page in enumerate(d, 1):
        rects = [(w.field_name, w.rect) for w in page.widgets()]
        for a in range(len(rects)):
            for b in range(a + 1, len(rects)):
                n1, r1 = rects[a]
                n2, r2 = rects[b]
                inter = r1 & r2
                if inter.is_valid and inter.get_area() > 4.0:
                    fail(f"{rel} p{i}: fields {n1} and {n2} overlap by "
                         f"{inter.get_area()/MM/MM:.1f}mm^2")
    d.close()


# --------------------------------------------------------------- data checks
def check_tracker():
    csv_path = os.path.join(STAGE, "05-Tracker", "One-Page-Day-Tracker.csv")
    heads = [h for _, h, _ in C.TRACKER_COLUMNS]
    with open(csv_path, encoding="utf-8-sig") as fh:
        rows = list(csv.reader(fh))
    if rows[0] != heads:
        fail(f"tracker CSV header mismatch: {rows[0]}")
    for n, r in enumerate(rows[1:], 2):
        if len(r) != len(heads):
            fail(f"tracker CSV row {n} has {len(r)} cells, expected {len(heads)}")
    ex = os.path.join(STAGE, "04-Example-Week", "Example-Week-Tracker.csv")
    with open(ex, encoding="utf-8-sig") as fh:
        ex_rows = list(csv.reader(fh))
    import examples as E
    if ex_rows[0] != E.TRACKER_HEADER:
        fail("example CSV header mismatch")
    for n, r in enumerate(ex_rows[1:], 2):
        if len(r) != len(E.TRACKER_HEADER):
            fail(f"example CSV row {n} has {len(r)} cells, expected {len(E.TRACKER_HEADER)}")
    if not os.path.exists(os.path.join(STAGE, "05-Tracker", "One-Page-Day-Tracker.xlsx")):
        fail("missing tracker XLSX")


# ------------------------------------------------------------------ copy lint
# "treat" is an ordinary English verb ("treat the file as disposable"), so it is
# only a claim when it is pointed at a condition. "treatment" never survives.
MEDICAL = [
    r"\bcure[sd]?\b", r"\btreatment\b",
    r"\btreat(s|ing|ed)?\b[^.\n]{0,45}\b(condition|conditions|disorder|symptoms|adhd|anxiety|"
    r"depression|illness|overwhelm|burnout|hyperfocus)\b",
    r"\btherapy\b", r"\bdiagnos", r"\bsymptom",
    r"\bclinically\b", r"\bmedicat", r"\bdopamine (detox|fast|reset)\b",
    r"\bADHD (cure|test)\b", r"\bbrain hack", r"\bneuroscience (proven|backed)\b",
]
HYPE = [r"\blife[- ]changing\b", r"\bguarantee[d]?\b", r"\bnever procrastinate again\b",
        r"\bproductivity hack", r"\blife[- ]admin\b.*\bsolve", r"\btransform your life\b",
        r"\b100%\b.*\bproof\b", r"\bbefore it.?s too late\b"]
SHAME = [r"\bstreaks?\b", r"\bno excuses\b", r"\bgrind\b", r"\bdon.?t give up\b",
         r"\bfailing\b", r"\bnever skip\b", r"\b30[- ]day challenge\b", r"\bfall behind\b",
         r"\bguilt[- ]free\b", r"\bjust do it\b"]
# "never" is deliberately absent: "never skip a day" is the shame framing we are
# screening for, so it must not count as its own negation.
NEGATED = re.compile(r"\bno\b|\bnot\b|\bnone\b|\bnothing\b|\bwithout\b", re.I)


def lint_strings(label, strings):
    for txt in strings:
        if any(k in txt.lower() for k in EXEMPT):
            continue
        for pat in MEDICAL:
            mo = re.search(pat, txt, re.I)
            if mo:
                fail(f"claim lint [{label}] '{mo.group(0)}' in: ...{txt[:80]}")
        for pat in HYPE + SHAME:
            mo = re.search(pat, txt, re.I)
            if not mo:
                continue
            window = txt[max(0, mo.start() - 90):mo.end() + 40]
            if NEGATED.search(window):
                continue          # "no streaks", "not a streak" - deliberate copy
            fail(f"tone lint [{label}] '{mo.group(0)}' in: ...{txt[:80]}")


def collect_strings():
    out = []
    def walk(o):
        if isinstance(o, str):
            out.append(o)
        elif isinstance(o, dict):
            for v in o.values():
                walk(v)
        elif isinstance(o, (list, tuple)):
            for v in o:
                walk(v)
    walk(C.PAGES)
    for k in ("GUIDE_INTRO", "GUIDE_SUBTITLE", "GUIDE_DISCLAIMER", "GUIDE_CREDITS"):
        out.append(getattr(C, k))
    walk(C.GUIDE_RULES)
    walk(C.GUIDE_PRINT)
    walk(C.GUIDE_MINUTES)
    walk(C.GUIDE_LOOP)
    walk(C.GUIDE_FALLING)
    walk(C.GUIDE_ON_SCREEN)
    walk(C.GUIDE_FAQ)
    walk(C.TRACKER_COLUMNS)
    walk(C.TRACKER_README)
    return out


def lint_marketing():
    """the listing is where claims actually reach customers, so lint it too"""
    mkt = os.path.abspath(os.path.join(HERE, "..", "marketing"))
    for f in sorted(os.listdir(mkt)):
        if not f.endswith(".md"):
            continue
        path = os.path.join(mkt, f)
        text = pathlib.Path(path).read_text(encoding="utf-8")
        # the docs contain the claims policy itself: skip marked lines/sections
        skip_until = None
        for ln in text.splitlines():
            low = ln.lower()
            if "lint-allow" in low:
                continue
            if low.startswith("## what not to write") or low.startswith("never:"):
                skip_until = "## "
                continue
            if skip_until and ln.strip().startswith(skip_until):
                skip_until = None
                continue
            if skip_until:
                continue
            if any(k in ln.lower() for k in EXEMPT):
                continue
            # internal memos discuss the claims policy, so they are linted for
            # claims but not for the words they are warning about
            pats = MEDICAL + HYPE if f != "gumroad-listing.md" else MEDICAL + HYPE + SHAME
            for pat in pats:
                mo = re.search(pat, ln, re.I)
                if not mo:
                    continue
                if NEGATED.search(ln[max(0, mo.start() - 90):mo.end() + 40]):
                    continue      # "no streaks", "not a score" - the product's own promise
                fail(f"storefront lint [{f}] '{mo.group(0)}' in: {ln[:90]}")


def check_pdf_text():
    """lint what actually got rendered, not just the source strings"""
    strings = []
    for root, _, files in os.walk(STAGE):
        for f in sorted(files):
            if not f.endswith(".pdf"):
                continue
            d = pymupdf.open(os.path.join(root, f))
            for page in d:
                strings.append(page.get_text())
            d.close()
    joined = "\n".join(strings)
    for pat in MEDICAL + HYPE:
        for mo in re.finditer(pat, joined, re.I):
            ctx = joined[max(0, mo.start() - 170):mo.end() + 60].replace("\n", " ")
            if any(k in ctx.lower() for k in EXEMPT):
                continue
            fail(f"rendered lint: '{mo.group(0)}' -> ...{ctx[-90:]}...")


# ------------------------------------------------------------ branding gate
# Two decisions are contractual and easy to regress by editing copy, so they are
# enforced on the *built artefacts*, not just the sources:
#   1. there is no product website - nothing a customer keeps may print a URL.
#   2. the phase-2 app is never promised free to v1 buyers; only the agreed
#      sentence, quoted verbatim, may describe it.
LEGACY = [r"\bonepageday\b", r"https?://", r"\bwww\."]
# a bare domain-looking token; the support address is "@ymlux.shop" and is excluded
BARE_DOMAIN = re.compile(r"(?<!@)\b[a-z0-9][a-z0-9-]{1,}\.(?:co|com|net|org|io|shop|dev|app)\b",
                         re.I)
FREE_APP = [r"\bat no (extra )?cost\b", r"\bno extra cost\b", r"\bfor free\b[^.]{0,30}\bapp\b",
            r"\bfree\b[^.]{0,20}\b(the |that |your )?(companion )?app\b",
            r"\bapp\b[^.]{0,40}\b(for free|free|included)\b",
            r"\b(get|gets you|get you)\b[^.]{0,25}\b(app|it)\b[^.]{0,25}\bfree\b"]
APP_SENTENCE = ("A local-first companion app is planned as an optional upgrade.")
SUPPORT = "support@ymlux.shop"


def artifact_texts():
    """(label, text) for everything a customer receives."""
    out = []
    for root, _dirs, files in os.walk(STAGE):
        for f in sorted(files):
            path = os.path.join(root, f)
            rel = os.path.relpath(path, STAGE)
            if f.endswith(".pdf"):
                d = pymupdf.open(path)
                out.append((rel, "\n".join(pg.get_text() for pg in d)))
                d.close()
            elif f.endswith((".txt", ".csv")):
                out.append((rel, pathlib.Path(path).read_text(encoding="utf-8", errors="replace")))
            elif f.endswith(".xlsx"):
                # only cell values: the OOXML boilerplate is full of namespace URIs
                # (purl.org, w3.org...) that are part of the format, not our copy.
                import openpyxl
                wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
                vals = [str(c.value) for ws in wb.worksheets for row in ws.iter_rows()
                        for c in row if isinstance(c.value, str)]
                wb.close()
                out.append((rel, "\n".join(vals)))
    return out


def check_branding():
    for label, text in artifact_texts():
        for pat in LEGACY:
            mo = re.search(pat, text, re.I)
            if mo:
                fail(f"branding [{label}]: '{mo.group(0)}' must not ship in a customer file")
        for mo in BARE_DOMAIN.finditer(text):
            fail(f"branding [{label}]: bare domain '{mo.group(0)}' - there is no product website")
        for pat in FREE_APP:
            mo = re.search(pat, text, re.I)
            if mo:
                fail(f"promise lint [{label}]: '{mo.group(0)}' promises the app for free")
    # every file name inside the upload must be clean too
    for name in pathlib.Path(STAGE).rglob("*"):
        if name.is_file() and re.search(r"onepageday\.(co|com)|\bymlux\b", name.name, re.I):
            fail(f"branding: file name '{name.name}' carries a website")
    # positive assertions: the support address is printed, the app wording is the agreed one
    guide_a4 = "\n".join(pg.get_text() for pg in pymupdf.open(
        os.path.join(STAGE, "01-Setup-Guide", "Start-Here-15-Minute-Guide-A4.pdf")))
    lic = pathlib.Path(os.path.join(STAGE, "License.txt")).read_text(encoding="utf-8")
    if SUPPORT not in guide_a4:
        fail(f"support address '{SUPPORT}' missing from the printed guide")
    if SUPPORT not in lic:
        fail(f"support address '{SUPPORT}' missing from License.txt")
    if "http" in guide_a4.lower() or "www." in guide_a4.lower():
        fail("the printed guide contains a URL")
    listing = pathlib.Path(os.path.abspath(os.path.join(HERE, "..", "marketing",
                                                        "gumroad-listing.md"))).read_text(
                                                        encoding="utf-8")
    if APP_SENTENCE not in listing or APP_SENTENCE not in guide_a4:
        fail("the agreed app wording is not used verbatim in the guide and the listing")


# ------------------------------------------------------- shipped-copy truth
# Everything a buyer is told about the files, checked against the files. These
# gates exist because the earlier drafts made promises the artefacts did not keep.
BANNED_COLUMNS = re.compile(r"\b(score|scores|percent|%|streak|rating|points|ranking)\b", re.I)


def check_example_fit():
    """no example string may be wider than the field it is typed into"""
    from reportlab.pdfbase.pdfmetrics import stringWidth
    bad = []
    for size in ("A4", "Letter"):
        path = os.path.join(STAGE, "04-Example-Week", "Example-Week-%s.pdf" % size)
        if not os.path.exists(path):
            continue
        d = pymupdf.open(path)
        for pno, page in enumerate(d, 1):
            for w in (page.widgets() or []):
                val = str(getattr(w, "field_value", "") or "")
                if not val or w.field_type_string != "Text":
                    continue
                fs = float(w.text_fontsize or 10.0)
                need = stringWidth(val, "Helvetica", fs)
                avail = w.rect.width - 4.0
                if need > avail:
                    bad.append("%s p%d %s needs %.0fpt, box has %.0fpt: %r"
                               % (size, pno, w.field_name, need, avail, val))
        d.close()
    for b in bad:
        fail("example text clips: " + b)
    return len(bad)


def check_manifest_matches_tree():
    """guide page 1 promises a folder list; it has to be the real folder list"""
    if not os.path.isdir(STAGE):
        return
    dirs = sorted(d for d in os.listdir(STAGE) if os.path.isdir(os.path.join(STAGE, d)))
    files = sorted(f for f in os.listdir(STAGE) if os.path.isfile(os.path.join(STAGE, f)))
    keys = [k for k, _v in C.GUIDE_MANIFEST]
    for want in dirs + files:
        if want not in keys:
            fail("shipped but unexplained: %s is in the bundle but not in GUIDE_MANIFEST" % want)
    for k in keys:
        if k not in dirs + files:
            fail("GUIDE_MANIFEST promises %s, which is not in the bundle" % k)
    if keys != sorted(dirs + files):
        fail("GUIDE_MANIFEST order %s does not match the bundle order %s"
             % (keys, sorted(dirs + files)))


def check_tracker_hygiene():
    """blank means blank: one row per day, no scoring columns, no strangers' data"""
    csv_path = os.path.join(STAGE, "05-Tracker", "One-Page-Day-Tracker.csv")
    xlsx_path = os.path.join(STAGE, "05-Tracker", "One-Page-Day-Tracker.xlsx")
    if not os.path.exists(csv_path):
        return
    lines = pathlib.Path(csv_path).read_text(encoding="utf-8-sig").splitlines()
    heads = [h.strip('\"') for h in lines[0].split(",")]
    for h in heads:
        if BANNED_COLUMNS.search(h):
            fail("tracker column %r looks like a scoring column" % h)
    if len(lines) != 1:
        fail("blank tracker CSV must be header-only, it has %d lines of content" % (len(lines) - 1))
    if not os.path.exists(xlsx_path):
        return
    import openpyxl
    wb = openpyxl.load_workbook(xlsx_path)
    import math
    # every heading must be readable the moment the file opens - no dragging
    # column borders to discover what a column is called
    for name in ("Tracker", "Example week"):
        if name not in wb.sheetnames:
            continue
        ws = wb[name]
        height = ws.row_dimensions[1].height or 15.0
        if not ws.freeze_panes:
            fail("tracker sheet %r has no frozen header row" % name)
        for i, cell in enumerate(ws[1], 1):
            if not cell.value:
                continue
            letter = openpyxl.utils.get_column_letter(i)
            wd = ws.column_dimensions[letter].width
            if not wd:
                fail("tracker sheet %r column %s (%r) has no width set - Excel will clip it"
                     % (name, letter, str(cell.value)[:24]))
                continue
            per, cur, lines = max(4.0, wd - 1.0), "", 1
            for word in str(cell.value).split():
                trial = (cur + " " + word).strip()
                if len(trial) <= per or not cur:
                    cur = trial
                else:
                    lines += 1
                    cur = word
            if lines * 11.5 + 10 > height + 0.6:
                fail("tracker sheet %r header %r needs %d lines but the header row is %.0fpt tall"
                     % (name, str(cell.value)[:24], lines, height))
    if "Tracker" not in wb.sheetnames or "Example week" not in wb.sheetnames:
        fail("tracker XLSX sheets are %s, expected a blank Tracker and a separate Example week"
             % wb.sheetnames)
    tr = wb["Tracker"]
    dirty = [(r, c.value) for r, row in enumerate(tr.iter_rows(min_row=2, max_row=41), 2)
             for c in row if c.value not in (None, "")]
    for r, v in dirty:
        fail("the blank Tracker sheet contains data in row %d: %r" % (r, str(v)[:40]))
    terms = set()
    for dv in tr.data_validations.dataValidation:
        terms.update(x.strip('\"') for x in (dv.formula1 or "").split(","))
    if not {"low", "some", "good"} <= terms:
        fail("tracker dropdowns do not offer the page 03 battery words: %s" % sorted(terms))
    if "yes" not in terms:
        fail("tracker dropdowns do not offer yes for the done columns")
    mb = wb["Menu bank"] if "Menu bank" in wb.sheetnames else None
    items = 0
    if mb is not None:
        for row in mb.iter_rows(values_only=True):
            for v in row:
                if isinstance(v, str) and v and not v.isupper() and not v.startswith(
                        ("MENU BANK", "Not a checklist", "Starters -", "Mains -", "Sides -",
                         "Desserts -", "Off the menu")):
                    items += 1
    claim = " ".join(k + " " + v for k, v in C.GUIDE_MANIFEST)
    mo = re.search(r"(\d+)[- ]item menu bank", claim)
    if mo and int(mo.group(1)) != items:
        fail("guide promises a %s-item menu bank, the spreadsheet has %d items"
             % (mo.group(1), items))
    if not mo:
        fail("GUIDE_MANIFEST should state the menu bank size as N-item, so it can be checked")
    wb.close()
    return items


def check_page_promises():
    """the copy on the pages has to be internally consistent"""
    nums = [int(n) for n, _t, _b in C.P4["steps"]]
    if nums != sorted(nums) or nums[0] != 1 or nums != list(range(1, len(nums) + 1)):
        fail("page 04 fifteen-minute steps are numbered %s, they must count 1..%d"
             % (nums, len(nums)))
    from reportlab.pdfbase.pdfmetrics import stringWidth
    col_w = 160.0                      # triage column, minus padding, in points
    for title, _sub, note in C.P1["triage"]:
        lines = []
        cur = ""
        for word in str(note).split():
            trial = (cur + " " + word).strip()
            if not cur or stringWidth(trial, "Helvetica-Oblique", 6.4) <= col_w:
                cur = trial
            else:
                lines.append(cur)
                cur = word
        lines.append(cur)
        if len(lines) > 2:
            fail("triage note for %s needs %d lines, the box fits two: %r"
                 % (title, len(lines), note))
    freq = " ".join(a + " " + b for a, b in C.GUIDE_FREQUENCY)
    for page in ("Page 01", "Page 02", "Page 03", "Page 04"):
        if page not in freq:
            fail("the how-often table never mentions %s" % page)
    if "once" not in dict(C.GUIDE_FREQUENCY)["Page 03 - Energy Menu"].lower():
        fail("page 03 must be described as build once, not reprinted daily")


def main():
    for size, folder in (("A4", "02-Pages-A4"), ("Letter", "03-Pages-US-Letter")):
        for slug, _name, _fn in pages_specs():
            check_pdf(os.path.join(STAGE, folder, f"{slug}-{size}.pdf"), 1, size, min_fields=18)
        check_pdf(os.path.join(STAGE, folder, f"All-Four-Pages-{size}.pdf"), 4, size,
                  min_fields=100)
        check_overlap(os.path.join(STAGE, folder, f"All-Four-Pages-{size}.pdf"))
        check_pdf(os.path.join(STAGE, "04-Example-Week", f"Example-Week-{size}.pdf"), 4, size,
                  min_fields=100)
        check_pdf(os.path.join(STAGE, "01-Setup-Guide",
                               f"Start-Here-15-Minute-Guide-{size}.pdf"), (5, 6), size)
    check_tracker()
    lint_strings("source", collect_strings())
    check_branding()
    check_example_fit()
    check_manifest_matches_tree()
    check_tracker_hygiene()
    check_page_promises()
    lint_marketing()
    check_pdf_text()

    zip_path = os.path.join(DIST, f"OnePageDay-v{C.VERSION}.zip")
    if not os.path.exists(zip_path):
        fail("missing upload zip")
    else:
        n = len(pymupdf.__dict__) and os.path.getsize(zip_path)
        print(f"zip: {os.path.basename(zip_path)}  {n/1024:.0f} KB")

    for w in WARNS:
        print("WARN ", w)
    if FAILS:
        for f in FAILS:
            print("FAIL ", f)
        print(f"\n{len(FAILS)} failure(s), {len(WARNS)} warning(s)")
        return 1
    print(f"\nverify: OK  ({len(WARNS)} warnings)")
    return 0


def pages_specs():
    import pages
    return [(r["slug"], r["name"], r["fn"]) for r in pages.RENDERERS]


if __name__ == "__main__":
    sys.exit(main())
