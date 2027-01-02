"""One Page Day - Gumroad artwork builder.

Composes the store cover and the preview carousel out of the *real* rendered
pages, so nothing in the listing shows a page that is not in the download.
Images are drawn with PIL (no fake mockups, no stock photos of desks).

    PYTHONPATH=../../.pylibs python3 poster.py        (writes ../marketing/img/*.png)
"""

from __future__ import annotations

import os

from PIL import Image, ImageDraw, ImageFont

import content as C

HERE = os.path.dirname(os.path.abspath(__file__))
PREV = os.path.abspath(os.path.join(HERE, "..", "preview"))
OUT = os.path.abspath(os.path.join(HERE, "..", "marketing", "img"))
FONT_DIR = os.path.join(HERE, "fonts")

BG = (245, 244, 241)          # warm paper
INK = (18, 20, 22)
GRAPHITE = (104, 110, 114)
FAINT = (150, 156, 160)
ACCENT = (33, 92, 84)
CARD = (255, 255, 255)
LINE = (210, 212, 210)

SANS = os.path.join(FONT_DIR, "LiberationSans-Regular.ttf")
SANS_B = os.path.join(FONT_DIR, "LiberationSans-Bold.ttf")
SANS_I = os.path.join(FONT_DIR, "LiberationSans-Italic.ttf")


def font(path, size):
    return ImageFont.truetype(path, size)


def tracked(draw, xy, text_, fnt, fill, tracking=0, anchor="la"):
    x, y = xy
    widths = [draw.textlength(ch, font=fnt) for ch in text_]
    total = sum(widths) + tracking * max(0, len(text_) - 1)
    if anchor == "ra":
        x -= total
    elif anchor == "ma":
        x -= total / 2
    for ch, wd in zip(text_, widths):
        draw.text((x, y), ch, font=fnt, fill=fill, anchor="la")
        x += wd + tracking
    return total


def page_img(name):
    p = os.path.join(PREV, name)
    if not os.path.exists(p):
        raise SystemExit(f"missing preview {p} - run shots.py first")
    return Image.open(p).convert("RGB")


def shadow(img, pad=26, blur=16, alpha=64, offset=(0, 10)):
    """paste `img` onto a bigger canvas with a soft drop shadow"""
    w, h = img.size
    canvas = Image.new("RGBA", (w + pad * 2, h + pad * 2 + offset[1]), (0, 0, 0, 0))
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle([pad + offset[0], pad + offset[1], pad + w + offset[0], pad + h + offset[1]],
                        radius=10, fill=(20, 25, 30, alpha))
    try:
        from PIL import ImageFilter
        layer = layer.filter(ImageFilter.GaussianBlur(blur))
    except Exception:
        pass
    canvas = Image.alpha_composite(canvas, layer)
    canvas.paste(img, (pad, pad), img if img.mode == "RGBA" else None)
    return canvas


def fit(d, txt, fnt, maxw):
    """truncate with a real ellipsis test, so nothing bleeds into the next column"""
    if d.textlength(txt, font=fnt) <= maxw:
        return txt
    while txt and d.textlength(txt + "..", font=fnt) > maxw:
        txt = txt[:-1]
    return (txt.rstrip() + "..") if txt else ""


def scale(img, target_h):
    return img.resize((int(img.width * target_h / img.height), target_h), Image.LANCZOS)


# ---------------------------------------------------------------- the cover
def cover(path, size=1200):
    img = Image.new("RGB", (size, size), BG)
    d = ImageDraw.Draw(img)
    m = int(size * 0.075)
    y = int(size * 0.066)

    tracked(d, (m, y), C.BRAND.upper(), font(SANS_B, int(size * 0.025)), ACCENT,
            tracking=int(size * 0.0075))
    y += int(size * 0.043)
    d.line([m, y, size - m, y], fill=LINE, width=2)
    y += int(size * 0.030)

    for line_ in ("FOUR PAGES.", "NO APP.", "NO STREAKS."):
        tracked(d, (m, y), line_, font(SANS_B, int(size * 0.098)), INK, tracking=-4)
        y += int(size * 0.104)

    d.text((m, y + 4), "The printable planner for busy, overwhelmed adults.",
           font=font(SANS_I, int(size * 0.030)), fill=GRAPHITE)
    y += int(size * 0.056)

    # format pill, sized to its own text
    pill_txt = "One-time purchase  ·  A4 + US Letter  ·  yours forever"
    pf = font(SANS_B, int(size * 0.020))
    pw = d.textlength(pill_txt, font=pf) + int(size * 0.05)
    ph = int(size * 0.046)
    d.rounded_rectangle([m, y, m + pw, y + ph], radius=ph // 2, outline=ACCENT, width=3)
    d.text((m + pw / 2, y + ph / 2), pill_txt, font=pf, fill=ACCENT, anchor="mm")
    y += ph + int(size * 0.030)

    # fanned pages: the actual product, rotated slightly
    names = ["All-Four-Pages-Letter-1.png", "All-Four-Pages-Letter-2.png",
             "All-Four-Pages-Letter-3.png", "All-Four-Pages-Letter-4.png"]
    th = int(size * 0.36)
    angles = [-6, -2, 2, 6]
    cards = []
    for nm in names:
        card = shadow(scale(page_img(nm), th), pad=16, blur=13, alpha=66)
        cards.append(card.rotate(angles[len(cards)], resample=Image.BICUBIC, expand=True))
    widest = max(c.width for c in cards)
    step = (size - 2 * m - widest) / max(1, len(cards) - 1)
    top = min(y, size - max(c.height for c in cards) - int(size * 0.03))
    for i, card in enumerate(cards):
        img.paste(card, (int(m + i * step - (card.width - widest) / 2),
                         int(top + (i % 2) * int(size * 0.006))), card)

    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, "PNG")
    return path


# ------------------------------------------------------- preview: the pages
def preview_pages(path, w=1400, h=880):
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    m = 90
    tracked(d, (m, 78), "WHAT YOU GET", font(SANS_B, 34), ACCENT, tracking=8)
    d.text((m, 130), "Four pages, designed against each other. Each one works alone.",
           font=font(SANS_I, 30), fill=GRAPHITE)

    names = [("All-Four-Pages-Letter-1.png", "01  BRAIN DUMP", "everything out of your head"),
             ("All-Four-Pages-Letter-2.png", "02  TODAY", "three things, hour by hour"),
             ("All-Four-Pages-Letter-3.png", "03  ENERGY MENU", "what to do when you can't start"),
             ("All-Four-Pages-Letter-4.png", "04  WEEKLY RESET", "fifteen minutes, once a week")]
    th = 600
    gap = 34
    total_w = 0
    cards = []
    for nm, ttl, sub in names:
        card = shadow(scale(page_img(nm), th), pad=16, blur=12, alpha=62)
        cards.append((card, ttl, sub))
        total_w += card.width
    scale_f = (w - 2 * m - gap * 3) / total_w
    x = m
    for (card, ttl, sub), (nm, _t, _s) in zip(cards, names):
        c2 = card.resize((int(card.width * scale_f), int(card.height * scale_f)), Image.LANCZOS)
        img.paste(c2, (int(x), 196), c2)
        d.text((int(x) + 4, 196 + c2.height + 20), ttl, font=font(SANS_B, 23), fill=INK)
        d.text((int(x) + 4, 196 + c2.height + 50), sub, font=font(SANS, 19), fill=FAINT)
        x += c2.width + gap
    d.line([m, h - 92, w - m, h - 92], fill=LINE, width=2)
    d.text((m, h - 70), "A4 and US Letter  ·  fillable on screen, printable on paper  ·  "
                        "undated, so no page can be missed",
           font=font(SANS, 21), fill=GRAPHITE)
    img.save(path, "PNG")
    return path


def place_pair(img, names, x0, y0, avail_w, avail_h, gap=44, th=700):
    """two page cards at equal height, fitted into the available box.
    Returns (bottom_y, left_w, right_w)."""
    cards = [shadow(scale(page_img(n), th), pad=16, blur=12, alpha=62) for n in names]
    ar = [c.height / c.width for c in cards]
    # start from the height limit, then shrink if the pair is too wide
    h = avail_h
    while True:
        w0 = int(h / ar[0]); w1 = int(h / ar[1])
        if w0 + w1 + gap <= avail_w or h < 80:
            break
        h = h * (avail_w - gap) / (w0 + w1 + gap)
    x = x0
    for i, c in enumerate(cards):
        nw = int(h / ar[i])
        c2 = c.resize((nw, h), Image.LANCZOS)
        img.paste(c2, (int(x), int(y0)), c2)
        x += nw + gap
    return y0 + h, int(h / ar[0]), int(h / ar[1])


# ------------------------------------------------- preview: the filled week
def preview_example(path, w=1400, h=980):
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    m = 90
    tracked(d, (m, 70), "A REAL WEEK, NOT A PERFECT ONE", font(SANS_B, 34), ACCENT, tracking=8)
    d.text((m, 122), "Every page in the download comes filled in once, for an ordinary week.",
           font=font(SANS_I, 29), fill=GRAPHITE)
    bottom, lw, rw = place_pair(img, ["Example-Week-A4-2.png", "Example-Week-A4-3.png"],
                                m, 190, w - 2 * m, h - 190 - 190)
    y = bottom + 30
    d.line([m, y, w - m, y], fill=LINE, width=2)
    d.text((m, y + 18), "Two of the three things got done. One day has no tracker row at all. "
                        "The reset moved to Sunday.", font=font(SANS_B, 23), fill=INK)
    d.text((m, y + 52), "That example is on purpose - a planner that only shows perfect weeks is "
                        "the planner you abandon by Thursday.", font=font(SANS, 21), fill=GRAPHITE)
    img.save(path, "PNG")
    return path


# ------------------------------------------------------ preview: the tracker
def preview_tracker(path, w=1400, h=940):
    import examples as E
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    m = 90
    tracked(d, (m, 72), "THE TRACKER, IF YOU WANT ONE", font(SANS_B, 34), ACCENT, tracking=8)
    d.text((m, 124), "Plain CSV plus a spreadsheet copy. No scores, no streak column, nothing to "
                     "catch up on.", font=font(SANS_I, 28), fill=GRAPHITE)

    cols = [("Day", .105, 1), ("AM", .075, 2), ("Big three 1", .255, 4), ("Done?", .085, 5),
            ("Menu item", .225, 11), ("Note", .255, 15)]
    avail = w - 2 * m
    widths = [int(avail * f) for _, f, _ in cols]
    widths[-1] += avail - sum(widths)
    x0, y0 = m, 214
    head_h, row_h = 58, 58
    rows = [r for r in E.TRACKER_WEEK]
    card_bottom = y0 + head_h + row_h * len(rows) + 18
    d.rounded_rectangle([x0 - 26, y0 - 26, w - m + 26, card_bottom], radius=16, fill=CARD,
                        outline=LINE, width=2)
    d.rectangle([x0 - 26, y0 - 26, w - m + 26, y0 + head_h - 22], fill=ACCENT)
    bf, rf = font(SANS_B, 20), font(SANS, 20)
    x = x0
    for (name, _f, _i), wd in zip(cols, widths):
        d.text((x + 4, y0 - 6), name, font=bf, fill=(255, 255, 255))
        x += wd
    y = y0 + head_h - 22
    for r, row in enumerate(rows):
        if r % 2:
            d.rectangle([x0 - 26, y, w - m + 26, y + row_h], fill=(249, 249, 247))
        x = x0
        for (name, _f, i), wd in zip(cols, widths):
            raw = str(row[i])
            v = fit(d, raw, rf, wd - 16)
            col = INK if raw else FAINT
            if name == "Done?" and raw:
                col = ACCENT
            d.text((x + 4, y + 16), v if raw else "-", font=rf, fill=col)
            x += wd
        y += row_h
    d.line([m, h - 128, w - m, h - 128], fill=LINE, width=2)
    d.text((m, h - 104), "Those rows are the example week, straight out of the download - "
                         "including the Wednesday with nothing in it.",
           font=font(SANS_B, 23), fill=INK)
    d.text((m, h - 70), "Opens in Excel, Numbers, Google Sheets, LibreOffice, or a text editor.",
           font=font(SANS, 21), fill=GRAPHITE)
    img.save(path, "PNG")
    return path


# -------------------------------------------------------- preview: the guide
def preview_guide(path, w=1400, h=980):
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    m = 90
    tracked(d, (m, 70), "FIFTEEN MINUTES, START TO FINISH", font(SANS_B, 34), ACCENT, tracking=8)
    d.text((m, 122), "A four-page guide: print it, set up once, then run it in two minutes a day.",
           font=font(SANS_I, 29), fill=GRAPHITE)
    bottom, lw, rw = place_pair(img, ["Start-Here-15-Minute-Guide-A4-2.png",
                                      "Start-Here-15-Minute-Guide-A4-4.png"],
                                m, 190, w - 2 * m, h - 190 - 190)
    y = bottom + 30
    d.text((m, y), "0:00 print   ·   2:00 brain dump   ·   7:00 triage   ·   10:00 today   ·   "
                   "12:00 the menu   ·   15:00 stop", font=font(SANS_B, 23), fill=INK)
    d.text((m, y + 34), "Printer troubleshooting, two ways to run it, what to do when you fall "
                        "off, and the licence - in plain English.", font=font(SANS, 21), fill=GRAPHITE)
    img.save(path, "PNG")
    return path


# ------------------------------------------------------ preview: what's not
def preview_not(path, w=1400, h=980):
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    m = 96
    tracked(d, (m, 96), "WHAT IS NOT IN IT", font(SANS_B, 36), ACCENT, tracking=9)
    d.text((m, 156), "Most of the features of a normal planner are the reason you left.",
           font=font(SANS_I, 30), fill=GRAPHITE)

    items = [
        ("No dates.", "Nothing here can be missed, because nothing here is dated."),
        ("No streaks.", "No counter, no score, no chain to break. A skipped week costs you nothing."),
        ("No app.", "PDFs and a CSV. They will open in ten years and they do not phone home."),
        ("No subscription.", "One purchase. The files are yours, and updates to them are free."),
        ("No setup.", "Fifteen minutes once, two minutes a morning. There is nothing to configure."),
        ("No advice.", "It is paper with good structure. Not medical or psychological advice, "
                       "and not a system you have to earn."),
    ]
    y = 268
    col_w = (w - 2 * m - 60) / 2
    for i, (head, body) in enumerate(items):
        col, rrow = i % 2, i // 2
        x = m + col * (col_w + 60)
        yy = y + rrow * 210
        d.text((x, yy), head, font=font(SANS_B, 40), fill=INK)
        lines = []
        words, cur = body.split(), ""
        for wd in words:
            t2 = (cur + " " + wd).strip()
            if d.textlength(t2, font=font(SANS, 24)) <= col_w or not cur:
                cur = t2
            else:
                lines.append(cur)
                cur = wd
        lines.append(cur)
        for j, ln in enumerate(lines):
            d.text((x, yy + 62 + j * 34), ln, font=font(SANS, 24), fill=GRAPHITE)
        d.line([x, yy + 172, x + col_w, yy + 172], fill=LINE, width=2)
    d.text((m, h - 96), f"{C.BRAND} v{C.VERSION}  ·  {C.TAGLINE}", font=font(SANS_B, 24),
           fill=ACCENT)
    img.save(path, "PNG")
    return path


def main():
    os.makedirs(OUT, exist_ok=True)
    jobs = [
        (cover, os.path.join(OUT, "00-cover-600x600.png")),
        (preview_pages, os.path.join(OUT, "01-the-four-pages.png")),
        (preview_example, os.path.join(OUT, "02-example-week.png")),
        (preview_tracker, os.path.join(OUT, "03-tracker.png")),
        (preview_guide, os.path.join(OUT, "04-setup-guide.png")),
        (preview_not, os.path.join(OUT, "05-whats-not-in-it.png")),
    ]
    for fn, path in jobs:
        fn(path)
        print("wrote", os.path.relpath(path, os.path.join(HERE, "..")))
    # a 600x600 thumb for the Gumroad thumbnail slot
    big = Image.open(os.path.join(OUT, "00-cover-600x600.png"))
    big.resize((600, 600), Image.LANCZOS).save(os.path.join(OUT, "00-thumb-600.png"), "PNG")
    print("wrote marketing/img/00-thumb-600.png")


if __name__ == "__main__":
    main()
