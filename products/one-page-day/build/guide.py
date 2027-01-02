"""One Page Day - the 15-minute setup guide (multi-page PDF, A4 and Letter).

Built with platypus flowables rather than absolute positioning: this document
is mostly prose and it needs to reflow cleanly between the two paper sizes.
"""

from __future__ import annotations

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (BaseDocTemplate, Frame, KeepTogether, PageBreak, PageTemplate,
                                Paragraph, Spacer, Table, TableStyle)
from reportlab.pdfbase.pdfmetrics import stringWidth

from kit import (BOLD, BOLDITAL, FAINT, GRAPHITE, HAIR, INK, ITAL, PAGES, REG, ACCENT,
                ACCENT_TINT, BOX, WORDMARK, m)
import content as C


def styles():
    s = {}
    s["h1"] = ParagraphStyle("h1", fontName=BOLD, fontSize=21, leading=24, textColor=INK,
                             spaceAfter=0, spaceBefore=0)
    s["h2"] = ParagraphStyle("h2", fontName=BOLD, fontSize=11.5, leading=14, textColor=ACCENT,
                             spaceBefore=0, spaceAfter=3)
    s["h3"] = ParagraphStyle("h3", fontName=BOLD, fontSize=9.5, leading=12, textColor=INK,
                             spaceBefore=0, spaceAfter=2)
    s["body"] = ParagraphStyle("body", fontName=REG, fontSize=9.6, leading=13.4, textColor=INK,
                               spaceAfter=5)
    s["lead"] = ParagraphStyle("lead", fontName=ITAL, fontSize=10.4, leading=15,
                               textColor=GRAPHITE, spaceAfter=8)
    s["small"] = ParagraphStyle("small", fontName=REG, fontSize=8.4, leading=11.6,
                                textColor=GRAPHITE, spaceAfter=3)
    s["tiny"] = ParagraphStyle("tiny", fontName=REG, fontSize=7.4, leading=10, textColor=FAINT)
    s["mono"] = ParagraphStyle("mono", fontName="Courier", fontSize=8.2, leading=11.4,
                               textColor=GRAPHITE)
    s["rule"] = ParagraphStyle("rule", fontName=BOLD, fontSize=9.8, leading=13, textColor=INK,
                               spaceAfter=1)
    s["rulesub"] = ParagraphStyle("rulesub", fontName=REG, fontSize=8.8, leading=12,
                                  textColor=GRAPHITE, spaceAfter=0)
    s["cell"] = ParagraphStyle("cell", fontName=REG, fontSize=8.8, leading=12, textColor=INK)
    s["cellb"] = ParagraphStyle("cellb", fontName=BOLD, fontSize=8.8, leading=12, textColor=INK)
    s["chip"] = ParagraphStyle("chip", fontName=BOLD, fontSize=9, leading=12, textColor=ACCENT)
    s["cap"] = ParagraphStyle("cap", fontName=BOLD, fontSize=8.2, leading=11, textColor=GRAPHITE)
    return s


def head_rule(w, text_, s):
    """section heading: tracked accent label + hairline"""
    tbl = Table([[Paragraph(text_.upper(), s["h2"])]], colWidths=[w])
    tbl.setStyle(TableStyle([
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ("LINEBELOW", (0, 0), (-1, -1), 0.8, INK),
    ]))
    return tbl


def cadence(body):
    """'Every morning it gets used. Rest of the sentence...' -> bold cadence + detail"""
    head, sep, rest = body.partition(". ")
    return ("<b>%s.</b>  %s" % (head, rest)) if sep else body


def kv_rows(items, w, s, chip_w=14.0):
    """[chip] label + body rows, used for the minute plan and the daily loop"""
    rows = []
    for a, b in items:
        if "  " in b:                      # "<b>label</b>  body" -> visible gap
            head, body = b.split("  ", 1)
            b = f"{head}&nbsp;&nbsp;{body}"
        rows.append([Paragraph(a, s["chip"]), Paragraph(b, s["cell"])])
    tbl = Table(rows, colWidths=[m(chip_w), w - m(chip_w)], hAlign="LEFT")
    tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (0, -1), 0),
        ("RIGHTPADDING", (0, 0), (0, -1), 6),
        ("LEFTPADDING", (1, 0), (1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ("LINEBELOW", (0, 0), (-1, -2), 0.4, HAIR),
    ]))
    return tbl


def qa_rows(items, w, s):
    rows = [[Paragraph(q, s["cellb"]), Paragraph(a, s["cell"])] for q, a in items]
    tbl = Table(rows, colWidths=[w * 0.34, w * 0.66], hAlign="LEFT")
    tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, 0), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LINEBELOW", (0, 0), (-1, -2), 0.4, HAIR),
    ]))
    return tbl


def callout(body, w, s, fill=ACCENT_TINT, stroke=BOX, style_key="small"):
    inner = Table([[Paragraph(body, s[style_key])]], colWidths=[w - m(6.0)])
    inner.setStyle(TableStyle([
        ("LEFTPADDING", (0, 0), (-1, -1), m(3.0)), ("RIGHTPADDING", (0, 0), (-1, -1), m(3.0)),
        ("TOPPADDING", (0, 0), (-1, -1), m(2.4)), ("BOTTOMPADDING", (0, 0), (-1, -1), m(2.4)),
    ]))
    outer = Table([[inner]], colWidths=[w], style=TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), fill),
        ("BOX", (0, 0), (-1, -1), 0.7, stroke),
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    return outer


def page_map(w, s):
    """the four pages and what feeds what, drawn as a strip of labelled boxes"""
    labels = [("01", "BRAIN DUMP", "get it out"),
              ("02", "TODAY", "pick three"),
              ("03", "ENERGY MENU", "fuel the day"),
              ("04", "WEEKLY RESET", "close the loop")]
    gap = m(6.5)
    cw = (w - gap * (len(labels) - 1)) / len(labels)
    arrow = ParagraphStyle("arrow", fontName=BOLD, fontSize=11, leading=12, textColor=ACCENT)
    cells, widths = [], []
    for i, (num, ttl, sub) in enumerate(labels):
        cells.append(Paragraph(
            f'<font color="#215C54"><b>{num}</b></font><br />'
            f'<font size="8.2"><b>{ttl}</b></font><br />'
            f'<font size="7" color="#6B6F72">{sub}</font>', s["cap"]))
        widths.append(cw)
        if i < len(labels) - 1:
            cells.append(Paragraph("&#8250;", arrow))
            widths.append(gap)
    tbl = Table([cells], colWidths=widths, hAlign="LEFT")
    box_cols = [0, 2, 4, 6]
    style = [("VALIGN", (0, 0), (-1, -1), "TOP"),
             ("ALIGN", (1, 0), (1, 0), "CENTER"),
             ("TOPPADDING", (0, 0), (-1, -1), 4),
             ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
             ("LEFTPADDING", (0, 0), (-1, -1), m(2.4)),
             ("RIGHTPADDING", (0, 0), (-1, -1), m(1.0))]
    style += [("BOX", (i, 0), (i, 0), 0.8, BOX) for i in box_cols]
    style += [("ALIGN", (i, 0), (i, 0), "CENTER") for i in (1, 3, 5)]
    tbl.setStyle(TableStyle(style))
    return tbl


def arrows(w, s):
    return Paragraph("each page feeds the next one &nbsp;·&nbsp; you never have to use all four "
                     "on the same day", s["tiny"])


def manifest(w, s, items):
    rows = [[Paragraph(f"<b>{n}</b>", s["cellb"]), Paragraph(d, s["cell"])] for n, d in items]
    tbl = Table(rows, colWidths=[w * 0.27, w * 0.73], hAlign="LEFT")
    tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (0, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LINEBELOW", (0, 0), (-1, -2), 0.4, HAIR),
    ]))
    return tbl


def build(path: str, page: str):
    g = PAGES[page]
    side, top, bottom = m(16.0), m(16.0), m(14.0)
    doc = BaseDocTemplate(
        path, pagesize=(m(g["W"]), m(g["H"])),
        leftMargin=side, rightMargin=side, topMargin=top, bottomMargin=bottom,
        title=f"{C.BRAND} - 15 minute setup guide",
        author=C.BRAND,
        subject="Setup guide for the One Page Day printable planner",
        creator=f"{C.BRAND} v{C.VERSION}",
    )
    s = styles()
    W = m(g["W"]) - 2 * side
    frame = Frame(side, bottom, W, m(g["H"]) - top - bottom, id="body",
                  leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)

    def on_page(canv, d):
        H = m(g["H"])
        canv.saveState()
        canv.setFont(BOLD, 6.8)
        canv.setFillColor(ACCENT)
        canv.drawString(side, H - top + m(4.0), WORDMARK)
        canv.setFont(REG, 6.8)
        canv.setFillColor(FAINT)
        right = f"{page.upper()}   ·   {C.GUIDE_TITLE}   ·   {d.page}"
        canv.drawRightString(m(g["W"]) - side, H - top + m(4.0), right)
        # footer
        canv.setStrokeColor(HAIR)
        canv.setLineWidth(0.6)
        canv.line(side, bottom - m(5.0), m(g["W"]) - side, bottom - m(5.0))
        canv.setFillColor(FAINT)
        canv.setFont(ITAL, 6.8)
        canv.drawString(side, bottom - m(9.0),
                        f"{C.BRAND} v{C.VERSION}  ·  undated pages, open formats, no subscription")
        canv.drawRightString(m(g["W"]) - side, bottom - m(9.0), C.SUPPORT_LINE)
        canv.restoreState()

    doc.addPageTemplates([PageTemplate(id="main", frames=[frame], onPage=on_page)])

    st = []
    # ---------------- page 1
    st.append(Spacer(1, m(6)))
    st.append(Paragraph("START HERE", s["h1"]))
    st.append(Paragraph(C.GUIDE_SUBTITLE, s["lead"]))
    st.append(head_rule(W, "what you actually bought", s))
    st.append(Spacer(1, m(2)))
    st.append(Paragraph(C.GUIDE_INTRO, s["body"]))
    st.append(Spacer(1, m(3)))
    st.append(page_map(W, s))
    st.append(Spacer(1, m(1.6)))
    st.append(arrows(W, s))
    st.append(Spacer(1, m(7)))
    st.append(head_rule(W, "the only four rules", s))
    st.append(Spacer(1, m(2)))
    for i, (ttl, body) in enumerate(C.GUIDE_RULES, 1):
        st.append(KeepTogether([
            Paragraph(f"{i}.  {ttl}", s["rule"]),
            Paragraph(body, s["rulesub"]),
            Spacer(1, m(3.2)),
        ]))
    st.append(Spacer(1, m(2)))
    st.append(callout("<b>In one line:</b> " + C.GUIDE_MINI.split(": ", 1)[1], W, s))
    st.append(Spacer(1, m(8)))
    st.append(head_rule(W, "what is in the download", s))
    st.append(Spacer(1, m(1)))
    st.append(manifest(W, s, C.GUIDE_MANIFEST))
    st.append(PageBreak())

    # ---------------- page 2
    st.append(Paragraph("SET UP IN FIFTEEN MINUTES", s["h1"]))
    st.append(Paragraph("One pass, start to finish. If a step takes longer than its slot, skip the "
                        "rest of the step and move on - the setup is allowed to be messy.", s["lead"]))
    st.append(head_rule(W, "the clock", s))
    st.append(Spacer(1, m(2)))
    st.append(kv_rows([(t, f"<b>{ttl}</b>  {body}") for t, ttl, body in C.GUIDE_MINUTES], W, s))

    st.append(head_rule(W, "printing", s))
    st.append(Spacer(1, m(2)))
    for b in C.GUIDE_PRINT:
        st.append(Paragraph("•  " + b, s["small"]))
    st.append(Spacer(1, m(4)))
    st.append(callout("<b>Both paper sizes are in the download.</b> A4 and US Letter have the same "
                      "layout and the same box sizes; only the margins differ. Pick one folder and "
                      "ignore the other - do not print a mix, or the pages will feel wrong in the hand.",
                      W, s))
    st.append(Spacer(1, m(8)))
    st.append(head_rule(W, "if the printer fights you", s))
    st.append(Spacer(1, m(1)))
    st.append(qa_rows(C.GUIDE_TROUBLE, W, s))
    st.append(PageBreak())

    # ---------------- page 3
    st.append(Paragraph("RUNNING IT", s["h1"]))
    st.append(Paragraph("Two minutes in the morning, thirty seconds at lunch, one at night. "
                        "Fifteen on the day you choose. That is the whole system.", s["lead"]))
    st.append(head_rule(W, "the daily loop", s))
    st.append(Spacer(1, m(2)))
    st.append(kv_rows(C.GUIDE_LOOP, W, s, 30))
    st.append(Spacer(1, m(8)))
    st.append(head_rule(W, "two ways to run it", s))
    st.append(Spacer(1, m(1)))
    st.append(qa_rows([(q, b) for q, b in C.GUIDE_MODES], W, s))

    # which page, how often - sits with the running-it section, kept whole
    st.append(Spacer(1, m(8)))
    st.append(KeepTogether([
        head_rule(W, "how often each page gets used", s),
        kv_rows([(a, cadence(b)) for a, b in C.GUIDE_FREQUENCY], W, s, 34),
    ]))
    st.append(Spacer(1, m(8)))
    st.append(head_rule(W, "when you fall off (you will, and it is in the design)", s))
    st.append(Spacer(1, m(2)))
    st.append(qa_rows(C.GUIDE_FALLING, W, s))
    st.append(Spacer(1, m(8)))
    # heading never gets left alone at the foot of a page
    st.append(KeepTogether([head_rule(W, "filling it in on screen", s), Spacer(1, m(2))]
                           + [Paragraph("•  " + b, s["small"]) for b in C.GUIDE_ON_SCREEN]))
    st.append(PageBreak())

    # ---------------- page 4
    st.append(Paragraph("THE TRACKER, THE QUESTIONS, THE SMALL PRINT", s["h1"]))
    st.append(Spacer(1, m(4)))
    st.append(head_rule(W, "using the tracker without using it as a report card", s))
    st.append(Spacer(1, m(2)))
    st.append(Paragraph("The CSV is one row per day. It has no scores, no percentages and nowhere to "
                        "put a streak number, because that is the mechanism that makes trackers "
                        "self-destruct. Fill a row on a day you used the pages. Skip days. Look back "
                        "once a week, at the Weekly Reset, and ask one question: what kept repeating? "
                        "That is information, not a verdict.", s["body"]))
    st.append(Spacer(1, m(6)))
    st.append(head_rule(W, "questions", s))
    st.append(Spacer(1, m(2)))
    st.append(qa_rows(C.GUIDE_FAQ, W, s))
    st.append(Spacer(1, m(8)))
    st.append(head_rule(W, "licence", s))
    st.append(Spacer(1, m(2)))
    for line in C.GUIDE_LICENSE:
        st.append(Paragraph(line.replace(" ", "&nbsp;") if line else "", s["small"]))
    st.append(Spacer(1, m(6)))
    st.append(head_rule(W, "not medical advice", s))
    st.append(Spacer(1, m(2)))
    st.append(callout(C.GUIDE_DISCLAIMER, W, s))
    st.append(Spacer(1, m(6)))
    st.append(Paragraph(C.GUIDE_CREDITS, s["tiny"]))

    doc.build(st)
    return path
