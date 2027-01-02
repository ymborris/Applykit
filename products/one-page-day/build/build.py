"""One Page Day - build everything.

    PYTHONPATH=../../.pylibs python3 build.py            (from products/one-page-day/build)

Outputs into ../dist/OnePageDay-v<version>/:
  01-Pages-A4/         four fillable + printable planner pages, plus one combined sheet
  02-Pages-US-Letter/  the same four pages for US Letter
  03-Setup-Guide/      the 15 minute guide, both paper sizes
  04-Tracker/          blank CSV + XLSX with dropdowns and the menu bank
  05-Example-Week/     the four pages pre-filled, both sizes, plus example CSV
  License.txt
and a single zip ready to upload to Gumroad.
"""

from __future__ import annotations

import os
import shutil
import sys

from kit import doc, register_fonts, geo
import pages
import guide as guide_mod
import tracker as tracker_mod
import examples as E
import content as C

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.abspath(os.path.join(HERE, "..", "dist"))
STAGE = os.path.join(DIST, f"OnePageDay-v{C.VERSION}")
SIZE_CODES = ["A4", "Letter"]
SIZE_DIR = {"A4": "01-Pages-A4", "Letter": "02-Pages-US-Letter"}


def reset_stage():
    if os.path.isdir(STAGE):
        shutil.rmtree(STAGE)
    for sub in ("01-Pages-A4", "02-Pages-US-Letter", "03-Setup-Guide", "04-Tracker",
                "05-Example-Week"):
        os.makedirs(os.path.join(STAGE, sub), exist_ok=True)


def render_page(path, size, spec, *, fillable=True, answers=None, checks=None):
    G = geo(size)
    c = doc(size, path, f"{C.BRAND} - {spec['name']} ({size})",
            "Undated printable planner page from the One Page Day bundle",
            "planner, printable, undated, brain dump, ADHD-friendly layout, no subscription")
    register_fonts()
    spec["fn"](c, G, ns=spec["ns"], fillable=fillable, answers=answers, checks=checks)
    c.showPage()
    c.save()
    return path


def render_all(path, size, **kw):
    """the four pages in one file, so a buyer can print the whole set in one job"""
    G = geo(size)
    c = doc(size, path, f"{C.BRAND} - all four pages ({size})",
            "The complete One Page Day page set in one printable file",
            "planner, printable, undated, brain dump, weekly reset")
    register_fonts()
    for spec in pages.RENDERERS:
        spec["fn"](c, G, ns=spec["ns"], **kw)
        c.showPage()
    c.save()
    return path


def main():
    register_fonts()
    reset_stage()
    made = []

    for size in SIZE_CODES:
        d = os.path.join(STAGE, SIZE_DIR[size])
        for spec in pages.RENDERERS:
            fname = f"{spec['slug']}-{size}.pdf"
            made.append(render_page(os.path.join(d, fname), size, spec))
        made.append(render_all(os.path.join(d, f"All-Four-Pages-{size}.pdf"), size,
                               fillable=True))
        # example week: same four pages, pre-filled
        made.append(render_example(
            os.path.join(STAGE, "05-Example-Week", f"Example-Week-{size}.pdf"), size))

    # guide, both sizes
    for size in SIZE_CODES:
        made.append(guide_mod.build(os.path.join(STAGE, "03-Setup-Guide",
                                                 f"Start-Here-15-Minute-Guide-{size}.pdf"), size))

    # tracker + example data
    made.append(tracker_mod.write_csv(os.path.join(STAGE, "04-Tracker", "One-Page-Day-Tracker.csv")))
    made.append(tracker_mod.write_xlsx(os.path.join(STAGE, "04-Tracker", "One-Page-Day-Tracker.xlsx")))
    made.append(tracker_mod.write_sample_csv(os.path.join(STAGE, "05-Example-Week",
                                                          "Example-Week-Tracker.csv")))

    with open(os.path.join(STAGE, "License.txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(C.GUIDE_LICENSE) + "\n")

    zip_path = make_zip()
    print(f"built {len(made)} files")
    for f in made:
        print("  ", os.path.relpath(f, DIST))
    print("zip:", os.path.relpath(zip_path, DIST))
    return STAGE, zip_path


def render_example(path, size):
    G = geo(size)
    c = doc(size, path, f"{C.BRAND} - example week ({size})",
            "The four One Page Day pages filled in for a real, incomplete week",
            "worked example, filled sample, planner")
    register_fonts()
    for spec in pages.RENDERERS:
        ex = E.EXAMPLE[spec["ns"]]
        spec["fn"](c, G, ns=spec["ns"], fillable=True, answers=ex["answers"], checks=ex["checks"])
        c.showPage()
    c.save()
    return path


def make_zip():
    """one archive, ready to attach to the Gumroad product.

    A copy lands in ../release/, the artefact that actually gets uploaded and that
    survives a wiped build directory. ../release/ is gitignored: the repository is
    public, so the paid files are never published from it.
    """
    archive = shutil.make_archive(STAGE, "zip", root_dir=DIST, base_dir=os.path.basename(STAGE))
    release = os.path.abspath(os.path.join(HERE, "..", "release"))
    os.makedirs(release, exist_ok=True)
    kept = os.path.join(release, os.path.basename(archive))
    shutil.copyfile(archive, kept)
    return kept


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
