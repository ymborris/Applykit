"""Review packet: every rendered page as a PNG plus full text dumps.

Nothing here changes a product file. It is the artefact you read when you want to
review the bundle without opening fourteen PDFs:

    deliverables/OnePageDay-v<version>-review-packet/
        MANIFEST.txt        what is in the packet + the bundle's sha256
        png/A4/*.png        every page of every A4 PDF, one file per page
        png/Letter/*.png    same for US Letter
        text/guide-A4.txt   the setup guide, complete, in reading order
        text/guide-Letter.txt
        text/planner-pages.txt   the printed text of all four pages, both sizes
        text/field-map.txt  every fillable field: name, type, position, value
        text/example-week.txt    the filled example week: text + the answers used
        text/tracker.txt         tracker columns, README sheet, menu bank, rows
        csv/*.csv           the two CSVs exactly as they ship

Run from build/:  PYTHONPATH=../../../.pylibs python3 review.py
The zip lands in ../../deliverables/ (gitignored - review material, not source).
"""
import os
import hashlib
import pathlib
import sys
import zipfile

import openpyxl
import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
DIST = os.path.join(ROOT, "dist")
STAGE = os.path.join(DIST, "OnePageDay-v%s" % __import__("content").VERSION)
OUT_DIR = os.path.abspath(os.path.join(ROOT, "..", "..", "deliverables"))
ZOOM = 2.0
BAR = "=" * 78
RULE = "-" * 78

sys.path.insert(0, HERE)
import content as C          # noqa: E402
import examples as E         # noqa: E402

# (label, bundle-relative pdf path) in the order a reviewer should read them
BOOK = {
    "A4": [
        ("01-brain-dump", "01-Pages-A4/01-brain-dump-A4.pdf"),
        ("02-today", "01-Pages-A4/02-today-A4.pdf"),
        ("03-energy-menu", "01-Pages-A4/03-energy-menu-A4.pdf"),
        ("04-weekly-reset", "01-Pages-A4/04-weekly-reset-A4.pdf"),
        ("05-all-four-pages", "01-Pages-A4/All-Four-Pages-A4.pdf"),
        ("06-example-week", "05-Example-Week/Example-Week-A4.pdf"),
        ("07-setup-guide", "03-Setup-Guide/Start-Here-15-Minute-Guide-A4.pdf"),
    ],
    "Letter": [
        ("01-brain-dump", "02-Pages-US-Letter/01-brain-dump-Letter.pdf"),
        ("02-today", "02-Pages-US-Letter/02-today-Letter.pdf"),
        ("03-energy-menu", "02-Pages-US-Letter/03-energy-menu-Letter.pdf"),
        ("04-weekly-reset", "02-Pages-US-Letter/04-weekly-reset-Letter.pdf"),
        ("05-all-four-pages", "02-Pages-US-Letter/All-Four-Pages-Letter.pdf"),
        ("06-example-week", "05-Example-Week/Example-Week-Letter.pdf"),
        ("07-setup-guide", "03-Setup-Guide/Start-Here-15-Minute-Guide-Letter.pdf"),
    ],
}


def pdf(rel):
    return os.path.join(STAGE, rel)


def render_pngs(out):
    """one PNG per page of every PDF; returns (count, listing lines)"""
    n, lines = 0, []
    for size, entries in BOOK.items():
        for label, rel in entries:
            doc = pymupdf.open(pdf(rel))
            for i, page in enumerate(doc, 1):
                pix = page.get_pixmap(matrix=pymupdf.Matrix(ZOOM, ZOOM), annots=True)
                name = "%s-%s_p%d-%d.png" % (size, label, doc.page_count, i)
                pix.save(os.path.join(out, "png", size, name))
                n += 1
                lines.append("  %s  %dx%d px  %.1f KB" % (name, pix.width, pix.height,
                                                          os.path.getsize(
                                                              os.path.join(out, "png", size, name)) / 1024))
            doc.close()
    return n, lines


def page_text(rel):
    doc = pymupdf.open(pdf(rel))
    txt = [pg.get_text() for pg in doc]
    doc.close()
    return txt


def dump_guide(out, size, rel):
    pages = page_text(rel)
    lines = [BAR, "SETUP GUIDE - full text, %s, %d pages" % (size, len(pages)), BAR]
    for i, t in enumerate(pages, 1):
        lines.append("\n" + RULE)
        lines.append("GUIDE PAGE %d of %d" % (i, len(pages)))
        lines.append(RULE)
        lines.append(t.strip())
    pathlib.Path(out, "text", "guide-%s.txt" % size.lower()).write_text("\n".join(lines) + "\n")


def dump_planner(out):
    lines = [BAR, "PLANNER PAGES - printed text of the four pages (A4; Letter differs",
             "only in line wrapping, both dumps follow per page)", BAR]
    for label, rel in BOOK["A4"][:4]:
        lines.append("\n" + BAR)
        lines.append(label.upper() + "   [A4]")
        lines.append(BAR)
        for i, t in enumerate(page_text(rel), 1):
            lines.append(t.strip())
    for label, rel in BOOK["Letter"][:4]:
        lines.append("\n" + BAR)
        lines.append(label.upper() + "   [US Letter]")
        lines.append(BAR)
        for i, t in enumerate(page_text(rel), 1):
            lines.append(t.strip())
    pathlib.Path(out, "text", "planner-pages.txt").write_text("\n".join(lines) + "\n")


def dump_fields(out):
    lines = [BAR, "FIELD MAP - every fillable field in every shipped PDF", BAR]
    total = 0
    for size, entries in BOOK.items():
        if size != "A4":
            continue
        for label, rel in entries:
            doc = pymupdf.open(pdf(rel))
            for pno, page in enumerate(doc, 1):
                ws = list(page.widgets() or [])
                lines.append("\n" + RULE)
                lines.append("%s  page %d/%d  %d field(s)" % (label, pno, doc.page_count, len(ws)))
                lines.append(RULE)
                for w in ws:
                    kind = w.field_type_string
                    val = getattr(w, "field_value", None)
                    r = w.rect
                    lines.append("  %-28s %-10s x=%5.1f y=%5.1f w=%5.1f h=%5.1f%s"
                                 % (w.field_name, kind, r.x0, r.y0, r.width, r.height,
                                    "" if val in (None, "") else "  = %s" % val))
                total += len(ws)
            doc.close()
    lines.append("\n%s\ntotal fillable fields across A4 PDFs: %d\n%s" % (BAR, total, BAR))
    pathlib.Path(out, "text", "field-map.txt").write_text("\n".join(lines) + "\n")
    return total


def dump_example(out):
    lines = [BAR, "EXAMPLE WEEK - the week that ships filled in", BAR]
    lines.append("\nThe four planner pages, filled. Printed text as it renders:")
    for i, t in enumerate(page_text("05-Example-Week/Example-Week-A4.pdf"), 1):
        lines.append("\n" + RULE)
        lines.append("EXAMPLE PAGE %d" % i)
        lines.append(RULE)
        lines.append(t.strip())
    lines.append("\n" + BAR)
    lines.append("ANSWERS USED (source values behind those fields)")
    lines.append(BAR)
    for slug in ("p1", "p2", "p3", "p4"):
        lines.append("\n[%s]" % slug)
        for k, v in E.EXAMPLE[slug]["answers"].items():
            if isinstance(v, (list, tuple)):
                lines.append("  %s:" % k)
                for it in v:
                    lines.append("      - %s" % it)
            else:
                lines.append("  %-22s %s" % (k, v))
        ticks = E.EXAMPLE[slug].get("checks", [])
        if ticks:
            lines.append("  ticked boxes: %s" % ", ".join(ticks))
    lines.append("\n" + BAR)
    lines.append("EXAMPLE TRACKER ROWS (Example-Week-Tracker.csv)")
    lines.append(BAR)
    lines.append("  " + " | ".join(E.TRACKER_HEADER))
    for row in E.TRACKER_WEEK:
        lines.append("  " + " | ".join("" if c is None else str(c) for c in row))
    pathlib.Path(out, "text", "example-week.txt").write_text("\n".join(lines) + "\n")


def dump_tracker(out):
    lines = [BAR, "TRACKER - columns, the README sheet, the menu bank, the rows", BAR]
    lines.append("\nCOLUMNS (key, header, what it means):")
    for key, head, note in C.TRACKER_COLUMNS:
        lines.append("  %-14s %-18s %s" % (key, head, note))
    lines.append("\n" + RULE)
    lines.append("TRACKER README sheet text")
    lines.append(RULE)
    for ln in "\n".join(C.TRACKER_README).splitlines():
        lines.append("  " + ln)
    xp = os.path.join(STAGE, "04-Tracker", "One-Page-Day-Tracker.xlsx")
    wb = openpyxl.load_workbook(xp)
    lines.append("\n" + RULE)
    lines.append("XLSX sheets: %s" % ", ".join(wb.sheetnames))
    lines.append(RULE)
    for ws in wb.worksheets:
        lines.append("\n[%s]  %d rows x %d cols" % (ws.title, ws.max_row, ws.max_column))
        for row in ws.iter_rows(values_only=True):
            cells = ["" if c is None else str(c) for c in row]
            if not any(cells):
                continue
            lines.append("  " + " | ".join(cells).rstrip(" |"))
    wb.close()
    with open(os.path.join(STAGE, "04-Tracker", "One-Page-Day-Tracker.csv"), encoding="utf-8-sig") as fh:
        csv_txt = fh.read()
    lines.append("\n" + RULE)
    lines.append("Blank tracker CSV, exactly as it ships (%d lines)" % len(csv_txt.splitlines()))
    lines.append(RULE)
    lines.append(csv_txt.strip())
    pathlib.Path(out, "text", "tracker.txt").write_text("\n".join(lines) + "\n")


def main():
    out = os.path.join(OUT_DIR, "OnePageDay-v%s-review-packet" % C.VERSION)
    for sub in ("png/A4", "png/Letter", "text", "csv"):
        os.makedirs(os.path.join(out, sub), exist_ok=True)
    for f in pathlib.Path(out).rglob("*"):
        if f.is_file():
            f.unlink()

    n, listing = render_pngs(out)
    dump_guide(out, "A4", "03-Setup-Guide/Start-Here-15-Minute-Guide-A4.pdf")
    dump_guide(out, "Letter", "03-Setup-Guide/Start-Here-15-Minute-Guide-Letter.pdf")
    dump_planner(out)
    fields = dump_fields(out)
    dump_example(out)
    dump_tracker(out)
    for f in ("04-Tracker/One-Page-Day-Tracker.csv", "05-Example-Week/Example-Week-Tracker.csv"):
        shutil_copy(os.path.join(STAGE, f), os.path.join(out, "csv", os.path.basename(f)))

    zp = os.path.join(ROOT, "..", "..", "deliverables",
                      "OnePageDay-v%s-review-packet.zip" % C.VERSION)
    bundle = os.path.join(ROOT, "release", "OnePageDay-v%s.zip" % C.VERSION)
    sha = hashlib.sha256(open(bundle, "rb").read()).hexdigest() if os.path.exists(bundle) else "(not built)"
    man = [BAR, "ONE PAGE DAY v%s - REVIEW PACKET" % C.VERSION, BAR, "",
           "Rendered pages: %d PNGs at %.1fx zoom (%d A4, %d US Letter)."
           % (n, ZOOM, len(list(pathlib.Path(out, 'png', 'A4').glob('*.png'))),
              len(list(pathlib.Path(out, 'png', 'Letter').glob('*.png')))),
           "Fillable fields across the A4 PDFs: %d." % fields,
           "", "PNG list:", "\n".join(listing), "",
           "Text dumps in text/ are complete: guide (both paper sizes), the four pages,",
           "the field map, the filled example week and the tracker.",
           "", "Bundle this packet describes: OnePageDay-v%s.zip  sha256 %s" % (C.VERSION, sha),
           "Nothing was modified to produce this packet."]
    pathlib.Path(out, "MANIFEST.txt").write_text("\n".join(man) + "\n")

    zip_out = os.path.abspath(zp)
    with zipfile.ZipFile(zip_out, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for f in sorted(pathlib.Path(out).rglob("*")):
            if f.is_file():
                z.write(f, os.path.join("review-packet", f.relative_to(out)))
    print("pngs: %d | packet: %s (%.1f MB)" % (n, zip_out, os.path.getsize(zip_out) / 1e6))
    print("files in packet: %d" % len(zipfile.ZipFile(zip_out).namelist()))


def shutil_copy(src, dst):
    import shutil
    shutil.copyfile(src, dst)


if __name__ == "__main__":
    main()
