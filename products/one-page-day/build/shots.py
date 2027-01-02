"""Render PDF pages to PNG so the build can be reviewed visually (and reused as
Gumroad preview images). Needs PyMuPDF; output goes to ../preview/."""

from __future__ import annotations

import os
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.abspath(os.path.join(HERE, "..", "dist"))
OUT = os.path.abspath(os.path.join(HERE, "..", "preview"))
ZOOM = 2.0  # ~144 dpi


def render(pdf, prefix=None, dpi_zoom=None, folder=OUT):
    os.makedirs(folder, exist_ok=True)
    zoom = dpi_zoom or ZOOM
    prefix = prefix or os.path.splitext(os.path.basename(pdf))[0]
    doc = pymupdf.open(pdf)
    paths = []
    for i, page in enumerate(doc, 1):
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), annots=True)
        p = os.path.join(folder, f"{prefix}-{i}.png")
        pix.save(p)
        paths.append(p)
    n = len(doc)
    doc.close()
    return paths, n


if __name__ == "__main__":
    targets = sys.argv[1:] or []
    if not targets:
        for root, _, files in os.walk(DIST):
            for f in sorted(files):
                if f.endswith(".pdf"):
                    targets.append(os.path.join(root, f))
    for t in targets:
        paths, n = render(t if os.path.isabs(t) else os.path.join(DIST, t))
        print(f"{os.path.relpath(t, DIST)}  ->  {n} pages")
