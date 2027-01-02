"""One Page Day - shared design system and PDF primitives.

Everything is measured in millimetres and converted to points, so the same
layout code renders both A4 (210x297) and US Letter (215.9x279.4).

Design rules for this product:
  * low ink  - hairlines instead of filled bars, no big solid blocks
  * low clutter - one accent colour, generous whitespace, nothing to decode
  * forgiving - every block must survive being left empty
"""

from __future__ import annotations

import os
from reportlab.lib.colors import Color
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT_DIR = os.path.join(HERE, "fonts")

MM = 72.0 / 25.4


def m(value: float) -> float:
    """millimetres -> points"""
    return value * MM


# --------------------------------------------------------------------------
# page geometry
# --------------------------------------------------------------------------
PAGES = {
    "A4": dict(code="A4", W=210.0, H=297.0, SIDE=13.0, TOP=12.0, BOTTOM=12.0),
    "Letter": dict(code="Letter", W=215.9, H=279.4, SIDE=13.0, TOP=12.0, BOTTOM=12.0),
}

# --------------------------------------------------------------------------
# palette (RGB floats 0-1)
# --------------------------------------------------------------------------
INK = Color(0.08, 0.09, 0.10, 1)          # titles, primary type
GRAPHITE = Color(0.42, 0.44, 0.46, 1)     # secondary type
FAINT = Color(0.62, 0.64, 0.66, 1)        # hints, footers
RULE = Color(0.76, 0.78, 0.79, 1)         # dotted writing rules
HAIR = Color(0.86, 0.87, 0.88, 1)         # hairlines
ACCENT = Color(0.13, 0.36, 0.33, 1)       # one accent: deep teal
ACCENT_TINT = Color(0.93, 0.96, 0.95, 1)  # very light section tint
BOX = Color(0.70, 0.72, 0.74, 1)          # box outlines / checkbox frames
WHITE = Color(1, 1, 1, 1)

# fonts ---------------------------------------------------------------------
REG, BOLD, ITAL, BOLDITAL = "Sans", "SansBd", "SansIt", "SansBdIt"
# AcroForm fields are restricted by ReportLab to the standard 14 faces;
# Helvetica is metrically compatible with Liberation Sans, so typed answers
# sit at the right size on the printed rules.
FORM_FONT = "Helvetica"


def register_fonts() -> None:
    if REG in pdfmetrics.getRegisteredFontNames():
        return
    for name, filename in (
        (REG, "LiberationSans-Regular.ttf"),
        (BOLD, "LiberationSans-Bold.ttf"),
        (ITAL, "LiberationSans-Italic.ttf"),
        (BOLDITAL, "LiberationSans-BoldItalic.ttf"),
    ):
        pdfmetrics.registerFont(TTFont(name, os.path.join(FONT_DIR, filename)))


# --------------------------------------------------------------------------
# text helpers
# --------------------------------------------------------------------------
def tw(text: str, font: str = REG, size: float = 9.0, tracking: float = 0.0) -> float:
    return pdfmetrics.stringWidth(text, font, size) + tracking * max(0, len(text) - 1)


def draw_tracked(c: Canvas, x: float, y: float, text: str, font: str = REG,
                 size: float = 9.0, tracking: float = 0.0, color: Color = INK) -> float:
    """drawString with letter-spacing; returns the x of the end."""
    c.setFont(font, size)
    c.setFillColor(color)
    cx = x
    for ch in text:
        c.drawString(cx, y, ch)
        cx += pdfmetrics.stringWidth(ch, font, size) + tracking
    return cx - tracking


def text(c: Canvas, x: float, y: float, s: str, font: str = REG, size: float = 9.0,
         color: Color = INK, align: str = "left", box_w: float | None = None,
         tracking: float = 0.0) -> None:
    if tracking:
        if align == "right" and box_w:
            x = x + box_w - tw(s, font, size, tracking)
        elif align == "center" and box_w:
            x = x + (box_w - tw(s, font, size, tracking)) / 2.0
        draw_tracked(c, x, y, s, font, size, tracking, color)
        return
    w = pdfmetrics.stringWidth(s, font, size)
    if align == "right":
        x = x + (box_w or w) - w
    elif align == "center":
        x = x + ((box_w or w) - w) / 2.0
    c.setFont(font, size)
    c.setFillColor(color)
    c.drawString(x, y, s)


def wrap(s: str, font: str, size: float, width: float, tracking: float = 0.0):
    words, lines, cur = s.split(), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if tw(trial, font, size, tracking) <= width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def paragraph(c: Canvas, x: float, y: float, s: str, width: float, font: str = REG,
              size: float = 8.6, leading: float = 11.0, color: Color = GRAPHITE,
              max_lines: int = 6) -> float:
    """Draw a wrapped paragraph, y counts downwards. Returns y after the block."""
    lines = wrap(s, font, size, width)[:max_lines]
    for i, line in enumerate(lines):
        text(c, x, y - size * 0.85 - i * leading, line, font, size, color)
    return y - len(lines) * leading


# --------------------------------------------------------------------------
# graphic primitives
# --------------------------------------------------------------------------
def rule(c: Canvas, x: float, y: float, w: float, color: Color = RULE,
         dashed: bool = True, width: float = 0.7) -> None:
    c.saveState()
    c.setStrokeColor(color)
    c.setLineWidth(width)
    c.setDash([1.4, 2.4] if dashed else [])
    c.line(x, y, x + w, y)
    c.restoreState()


def line(c: Canvas, x: float, y: float, w: float, color: Color = HAIR, width: float = 0.6) -> None:
    c.saveState()
    c.setStrokeColor(color)
    c.setLineWidth(width)
    c.setDash([])
    c.line(x, y, x + w, y)
    c.restoreState()


def box(c: Canvas, x: float, y: float, w: float, h: float, stroke: Color = BOX,
        fill: Color | None = None, width: float = 0.8, radius: float = 1.4) -> None:
    c.saveState()
    c.setLineWidth(width)
    c.setStrokeColor(stroke if stroke else WHITE)
    if fill is not None:
        c.setFillColor(fill)
    c.roundRect(x, y, w, h, radius, stroke=1 if stroke else 0, fill=1 if fill is not None else 0)
    c.restoreState()


# --------------------------------------------------------------------------
# form widgets
# --------------------------------------------------------------------------
def field(c: Canvas, x: float, y: float, w: float, h: float, name: str,
          *, value: str = "", placeholder: str = "", font_size: float = 10.5,
          fillable: bool = True, underline: bool = True, multiline: bool = False,
          maxlen: int = 0, tooltip: str = "", dash_below: bool = False,
          tint: Color | None = None) -> None:
    """A writing space: visible ruled box + (optionally) a fillable AcroForm field.

    y is the TOP of the field. Works identically when printed by hand.
    """
    top = y
    bot = y - h
    if underline:
        if dash_below:
            rule(c, x, bot + m(0.4), w)
        else:
            line(c, x, bot, w, color=RULE, width=0.7)
    if tint is not None:
        box(c, x, bot, w, h, stroke=None, fill=tint, radius=1.0)
    if placeholder and not value:
        text(c, x + m(0.8), bot + h * 0.30, placeholder, ITAL, font_size - 1.9, FAINT)
    if fillable:
        flags = "multiline" if multiline else ""
        c.acroForm.textfield(
            name=name, value=value, tooltip=tooltip or name.replace(".", " "),
            x=x, y=bot, width=w, height=h,
            fontName=FORM_FONT, fontSize=font_size,
            textColor=INK, fillColor=None, borderColor=None, borderWidth=0,
            fieldFlags=flags, maxlen=maxlen,
        )


def checkbox(c: Canvas, cx: float, cy: float, size: float = 3.4, *,
             name: str, checked: bool = False, fillable: bool = True,
             label: str = "", label_font: str = REG, label_size: float = 8.6,
             label_color: Color = GRAPHITE, gap: float = 1.8) -> None:
    """Draw a tick box (cx, cy = centre) and register it as a form checkbox."""
    s = m(size)
    x, y = cx - s / 2.0, cy - s / 2.0
    box(c, x, y, s, s, stroke=BOX, fill=None, width=0.85, radius=0.6)
    if fillable:
        c.acroForm.checkbox(
            name=name, x=x, y=y, size=s, checked=checked,
            buttonStyle="check", shape="square",
            fillColor=None, borderColor=None, borderWidth=0,
            fieldFlags="", annotationFlags="print",
        )
    if label:
        text(c, x + s + m(gap), cy - label_size * 0.34, label, label_font, label_size, label_color)


# --------------------------------------------------------------------------
# page furniture
# --------------------------------------------------------------------------
def geo(page: str) -> dict:
    """Resolved geometry (points) for a page code."""
    g = PAGES[page]
    side, top, bot = m(g["SIDE"]), m(g["TOP"]), m(g["BOTTOM"])
    return dict(
        code=page, W=m(g["W"]), H=m(g["H"]),
        x0=side, x1=m(g["W"]) - side, side=side, top=top, bottom=bot,
        y0=m(g["H"]) - top,          # top content edge (PDF origin is bottom-left)
        y1=bot,                      # bottom content edge
        cw=m(g["W"]) - 2 * side,     # content width
        ch=m(g["H"]) - top - bot,    # content height
    )


WORDMARK = "ONE PAGE DAY"


def header(c: Canvas, G: dict, *, index: str, title: str, kicker: str,
           page: str = "A4") -> float:
    """Title band. Returns the y (points) where content may start."""
    x, W = G["x0"], G["cw"]
    y = G["y0"]
    # micro row: "01 / brain dump" wordmark left, format right
    text(c, x, y - m(3.0), WORDMARK, BOLD, 6.6, ACCENT, tracking=m(0.9))
    right = f"{index} / 04   ·   {page.upper()}   ·   UNDATED"
    text(c, x, y - m(3.0), right, REG, 6.6, FAINT, align="right", box_w=W, tracking=m(0.6))
    y -= m(8.0)
    text(c, x, y - m(6.4), title, BOLD, 22, INK, tracking=m(1.5))
    y -= m(9.4)
    if kicker:
        y = paragraph(c, x, y, kicker, W, ITAL, 8.8, m(4.2), GRAPHITE, max_lines=2)
        y -= m(1.0)
    line(c, x, y - m(1.4), W, color=INK, width=1.0)
    return y - m(4.0)


def footer(c: Canvas, G: dict, note: str) -> None:
    y = G["y1"]
    line(c, G["x0"], y + m(6.6), G["cw"], color=HAIR, width=0.6)
    text(c, G["x0"], y + m(2.4), note, ITAL, 8.0, FAINT, box_w=G["cw"], align="center")


def allocate(y_top: float, y_bottom: float, weights, mins=None, gap: float = 0.0):
    """Split the vertical space between y_top and y_bottom by block weights.

    Returns a list of (height, y_top_of_block) with y counting upwards (PDF).
    """
    n = len(weights)
    gap = m(gap)
    total = (y_top - y_bottom) - gap * (n - 1)
    sw = sum(weights)
    heights = [total * w / sw for w in weights]
    if mins:
        mins = [m(v) for v in mins]
        deficit = sum(max(0.0, mn - h) for h, mn in zip(heights, mins))
        if deficit > 0:
            flexible = [(i, heights[i] - mins[i]) for i in range(n)
                        if heights[i] - mins[i] > 0]
            pool = sum(f for _, f in flexible) or 1.0
            for i, f in flexible:
                heights[i] = max(mins[i], heights[i] - deficit * f / pool)
    blocks, y = [], y_top
    for h in heights:
        blocks.append((h, y))
        y -= h + gap
    return blocks


def fixed_split(top: float, bot: float, specs, gap: float = 4.0):
    """Split vertical space into fixed mm blocks and flex weight blocks.

    specs: [("fixed", 20.0), ("flex", 1.0), ...]  ->  [(h, y_top), ...]
    """
    gapv = m(gap)
    total = top - bot - gapv * (len(specs) - 1)
    fixed = sum(m(v) for kind, v in specs if kind == "fixed")
    flexw = sum(v for kind, v in specs if kind == "flex") or 1.0
    rest = total - fixed
    out, y = [], top
    for kind, v in specs:
        h = m(v) if kind == "fixed" else max(m(20.0), rest * v / flexw)
        out.append((h, y))
        y -= h + gapv
    return out


# --------------------------------------------------------------------------
# composite building blocks
# --------------------------------------------------------------------------
def section(c: Canvas, x: float, y: float, w: float, label: str, hint: str = "",
            *, color: Color = ACCENT, rule_below: bool = True) -> float:
    """Section label + optional 'ideas:' hint. Returns y where the rows start."""
    text(c, x, y - m(3.2), label, BOLD, 9.2, color, tracking=m(1.0))
    y -= m(5.6)
    if hint:
        y = paragraph(c, x, y, hint, w, REG, 7.4, m(3.4), FAINT, max_lines=1)
        y -= m(1.2)
    if rule_below:
        line(c, x, y, w, color=HAIR, width=0.6)
        y -= m(2.2)
    return y


def doc(page: str, filename: str, title: str, subject: str, keywords: str) -> Canvas:
    G = geo(page)
    c = Canvas(filename, pagesize=(G["W"], G["H"]), pageCompression=1)
    c.setTitle(title)
    c.setAuthor("One Page Day")
    c.setSubject(subject)
    c.setKeywords(keywords)
    c.setCreator("One Page Day v1.0")
    c.setProducer("One Page Day print build")
    return c
