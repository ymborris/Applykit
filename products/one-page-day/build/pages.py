"""One Page Day - the four planner pages.

Each renderer takes a canvas, resolved geometry and a namespace (so the four
pages can share one combined PDF without field-name collisions) and draws into
a rectangle, working downwards from its top edge.

  fillable=True   -> ruled layout plus AcroForm text fields and checkboxes
  fillable=False  -> identical layout, no form fields (pure print sheet)
  answers/checks  -> pre-filled values, used for the Example Week

Coordinates are points, origin bottom-left; `top` is the y of a block's top
edge and everything inside advances downwards. Widths and heights are in mm.
"""

from __future__ import annotations

from kit import (box, checkbox, field, fixed_split, footer, header, line, m, paragraph,
                 rule, section, text, tw, BOLD, FAINT, GRAPHITE, HAIR, INK, ITAL, REG,
                 ACCENT, ACCENT_TINT, BOX, RULE, WHITE)
import content as C


# --------------------------------------------------------------- primitives
def numeral(c, cx, cy, n, d=6.6, color=ACCENT, size=8.6):
    """circled number marker centred on (cx, cy)"""
    s = m(d)
    c.saveState()
    c.setStrokeColor(color)
    c.setLineWidth(0.9)
    c.circle(cx, cy, s / 2.0, stroke=1, fill=0)
    c.restoreState()
    text(c, cx - s / 2.0, cy - size * 0.36, n, BOLD, size, color, align="center", box_w=s)


def chip(c, x, y_top, label, h=5.2, color=ACCENT, size=7.2):
    """small outline chip; returns its width"""
    wd = m(2.2) + tw(label, BOLD, size, m(0.6)) + m(2.2)
    box(c, x, y_top - m(h), wd, m(h), stroke=color, fill=None, width=0.8, radius=1.0)
    text(c, x, y_top - m(h / 2.0) - size * 0.36, label, BOLD, size, color,
         align="center", box_w=wd)
    return wd


def rows(c, x, y_top, w, h, keys, *, ns, answers, fillable, tick=False, checks=(),
         font_size=9.8, dash=True, labels=None, label_w=0.0, min_rh=0.0, max_rh=999.0):
    """Evenly spaced writing rows filling h, each row = one rule to write on.

    The rule sits at the bottom of the row; the typing field and the tick box
    both rest on that rule, so typed text, handwriting and checkboxes line up.
    """
    n = len(keys)
    if not n:
        return y_top
    rh = max(min_rh, min(max_rh, h / n))
    # label_w arrives in points (it is a measured column width, not a mm value)
    lead = (m(6.4) if tick else 0.0) + (label_w if labels else 0.0)
    fx, fw = x + lead, w - lead
    for i, key in enumerate(keys):
        bottom = y_top - rh * (i + 1)
        ly = bottom + m(1.6)
        if tick:
            checkbox(c, x + m(2.0), ly + m(2.5), 3.4, name=f"{ns}.{key}.c", checked=key in checks)
        if labels:
            text(c, x + (m(6.4) if tick else 0.0), ly + m(1.0), labels[i], BOLD, 8.0, GRAPHITE,
                 tracking=m(0.5))
        if dash:
            rule(c, fx, ly, fw)
        else:
            line(c, fx, ly, fw, color=RULE, width=0.6)
        if fillable:
            # a 6.2mm band sitting on the rule: enough room to click, and the
            # typed line lands right on top of the rule instead of floating
            field(c, fx, ly + m(6.2), fw, m(6.2), f"{ns}.{key}", value=answers.get(key, ""),
                  font_size=font_size, underline=False)
    return y_top - rh * n


def _wrap(txt, width, font, size, max_lines=2):
    """Split a caption so it cannot run past the box it belongs to."""
    lines, cur = [], ""
    for wd in str(txt).split():
        trial = (cur + " " + wd).strip()
        if not cur or tw(trial, font, size) <= width:
            cur = trial
        elif len(lines) < max_lines - 1:
            lines.append(cur)
            cur = wd
        else:
            while cur and tw(cur + " ...", font, size) > width:
                cur = cur[:-1].rstrip()
            return lines + [cur + " ..."]
    return lines + [cur]


# ------------------------------------------------------------- 01 BRAIN DUMP
def brain_dump(c, G, ns="p1", fillable=True, answers=None, checks=None):
    answers = answers or {}
    y = header(c, G, index=C.P1["index"], title=C.P1["title"], kicker=C.P1["kicker"],
               page=G["code"])
    W, x = G["cw"], G["x0"]
    blocks = fixed_split(y, G["y1"] + m(9.0),
                         [("fixed", 19.0), ("flex", 1.0), ("fixed", 47.0)], gap=4.0)

    # --- the three instructions
    h, top = blocks[0]
    steps = C.P1["steps"]
    gapw = m(3.0)
    cwid = (W - gapw * (len(steps) - 1)) / len(steps)
    for i, (num, ttl, sub) in enumerate(steps):
        sx = x + i * (cwid + gapw)
        box(c, sx, top - h, cwid, h, stroke=BOX, fill=ACCENT_TINT, width=0.7, radius=1.6)
        numeral(c, sx + m(5.2), top - h / 2.0, num, 6.4, size=8.0)
        text(c, sx + m(9.8), top - m(7.2), ttl, BOLD, 8.0, INK)
        paragraph(c, sx + m(9.8), top - m(8.2), sub, cwid - m(12.0), REG, 6.6, m(3.0),
                  GRAPHITE, max_lines=2)

    # --- the dump itself: two columns of rules
    h, top = blocks[1]
    col_gap = m(9.0)
    colw = (W - col_gap) / 2.0
    target = m(9.4)
    usable = h - m(6.0)
    n = max(6, int(usable / target))
    spacing = usable / n
    items = answers.get("_items")
    text(c, x, top - m(2.4), C.P1["aside"], ITAL, 6.8, FAINT, align="right", box_w=W)
    for col in range(2):
        cx0 = x + col * (colw + col_gap)
        for r in range(n):
            key = f"line.{col}.{r}"
            if items is not None:
                idx = col * n + r
                value = items[idx] if idx < len(items) else ""
            else:
                value = answers.get(key, "")
            ry = top - m(6.0) - spacing * r
            if fillable:
                field(c, cx0, ry, colw, spacing - m(1.2), f"{ns}.{key}",
                      value=value, font_size=9.6, underline=False)
            line(c, cx0, ry - spacing + m(0.8), colw, color=HAIR, width=0.55)
    pass

    # --- triage
    h, top = blocks[2]
    label_y = section(c, x, top, W, C.P1["triage_label"], rule_below=True)
    cols = C.P1["triage"]
    cwid = (W - m(3.0) * 2) / 3.0
    bh = label_y - m(1.0) - (top - h)
    head_h = m(7.4)
    rows_n = 3
    for i, (ttl, sub, note) in enumerate(cols):
        sx = x + i * (cwid + m(3.0))
        by = label_y - bh
        box(c, sx, by, cwid, bh, stroke=BOX, fill=None, width=0.8, radius=1.8)
        text(c, sx + m(2.8), label_y - m(5.2), ttl, BOLD, 8.4, INK, tracking=m(0.8))
        text(c, sx + m(2.8) + tw(ttl, BOLD, 8.4, m(0.8)) + m(3.4), label_y - m(5.2), sub,
             ITAL, 6.8, GRAPHITE)
        inner_top = label_y - head_h
        inner_bot = by + m(8.0)
        rh = (inner_top - inner_bot) / rows_n
        for r in range(rows_n):
            key = f"triage.{i}.{r}"
            ry = inner_top - rh * (r + 1)
            if fillable:
                field(c, sx + m(2.8), ry + rh, cwid - m(5.6), rh - m(1.6), f"{ns}.{key}",
                      value=answers.get(key, ""), font_size=9.0, dash_below=True)
            else:
                rule(c, sx + m(2.8), ry + m(1.0), cwid - m(5.6))
        note_lines = _wrap(note, cwid - m(5.6), ITAL, 6.4, 2)
        # y grows upward here, so the first wrapped line starts above the last one
        note_top = inner_bot - m(4.6) + (len(note_lines) - 1) * m(3.0)
        for i, ln in enumerate(note_lines):
            text(c, sx + m(2.8), note_top - i * m(3.0), ln, ITAL, 6.4, FAINT)

    footer(c, G, C.P1["footer"])


# ------------------------------------------------------------------- 02 TODAY
def today(c, G, ns="p2", fillable=True, answers=None, checks=None):
    answers, checks = answers or {}, checks or set()
    y = header(c, G, index=C.P2["index"], title=C.P2["title"], kicker=C.P2["kicker"],
               page=G["code"])
    W, x = G["cw"], G["x0"]
    blocks = fixed_split(y, G["y1"] + m(9.0),
                         [("fixed", 10.0), ("fixed", 60.0), ("fixed", 33.0), ("flex", 1.0)],
                         gap=4.0)

    # --- day / date / battery on one measured line
    h, top = blocks[0]
    mid = top - h / 2.0
    bat = C.P2["battery"]
    bat_lab = C.P2["battery_label"]
    bat_w = tw(bat_lab, BOLD, 7.4, m(0.9)) + m(4.5)
    for lbl in bat:
        bat_w += m(5.6) + tw(lbl, REG, 8.2) + m(4.4)
    bx = x + W - bat_w

    def write_label(cx, s, color=GRAPHITE):
        text(c, cx, mid - m(1.2), s, BOLD, 7.6, color, tracking=m(0.9))
        return cx + tw(s, BOLD, 7.6, m(0.9)) + m(3.0)

    cx = write_label(x, C.P2["day_field"])
    fw = m(26.0)
    if fillable:
        field(c, cx, mid + m(3.4), fw, m(7.0), f"{ns}.day", value=answers.get("day", ""),
              font_size=11)
    else:
        rule(c, cx, mid - m(3.4), fw)
    cx = write_label(cx + fw + m(6.5), C.P2["date_field"])
    dw = min(m(30.0), bx - m(8.0) - cx)
    if dw > m(12.0):
        if fillable:
            field(c, cx, mid + m(3.4), dw, m(7.0), f"{ns}.date", value=answers.get("date", ""),
                  font_size=11)
        else:
            rule(c, cx, mid - m(3.4), dw)
        cx += dw
    text(c, bx, mid - m(1.2), bat_lab, BOLD, 7.4, ACCENT, tracking=m(0.9))
    cxb = bx + tw(bat_lab, BOLD, 7.4, m(0.9)) + m(4.5)
    for lbl in bat:
        key = f"bat.{lbl}"
        checkbox(c, cxb + m(1.9), mid, 3.6, name=f"{ns}.{key}", checked=key in checks)
        text(c, cxb + m(5.6), mid - m(1.2), lbl, REG, 8.2, INK)
        cxb += m(5.6) + tw(lbl, REG, 8.2) + m(4.4)

    # --- the big three
    h, top = blocks[1]
    y2 = section(c, x, top, W, C.P2["big_label"], C.P2["big_hint"])
    inner_top, inner_bot = y2 - m(1.5), top - h
    rh = (inner_top - inner_bot) / 3.0
    done_w = m(21.0)
    for i in range(3):
        key, ckey = f"big.{i}", f"big.done.{i}"
        ry = inner_top - rh * (i + 1)
        numeral(c, x + m(4.0), ry + rh / 2.0, str(i + 1), 7.4)
        bx0, bw = x + m(8.8), W - m(8.8) - done_w
        box(c, bx0, ry + m(1.2), bw, rh - m(2.4), stroke=BOX, fill=None, width=0.9, radius=2.0)
        if fillable:
            field(c, bx0 + m(2.0), ry + rh - m(2.0), bw - m(4.0), rh - m(5.0), f"{ns}.{key}",
                  value=answers.get(key, ""), font_size=11.5, underline=False)
        text(c, x + W - done_w + m(1.0), ry + rh / 2.0 - m(1.2), "done", ITAL, 7.4, FAINT)
        checkbox(c, x + W - m(3.8), ry + rh / 2.0, 5.0, name=f"{ns}.{ckey}", checked=ckey in checks)

    # --- small & quick: two columns, two rows
    h, top = blocks[2]
    y2 = section(c, x, top, W, C.P2["small_label"], C.P2["small_hint"])
    text(c, x + W, top - m(3.4), "or leave all four blank", ITAL, 6.8, FAINT,
         align="right", box_w=W)
    inner_top, inner_bot = y2 - m(1.5), top - h + m(2.0)
    col_gap = m(9.0)
    colw = (W - col_gap) / 2.0
    rh = (inner_top - inner_bot) / 2.0
    for i in range(4):
        key = f"small.{i}"
        col, rrow = divmod(i, 2)
        sx = x + col * (colw + col_gap)
        ry = inner_top - rh * (rrow + 1)
        if fillable:
            field(c, sx, ry + rh, colw - m(2.0), rh - m(1.6), f"{ns}.{key}",
                  value=answers.get(key, ""), font_size=9.8, dash_below=True)
        else:
            rule(c, sx, ry + m(1.0), colw - m(2.0))
    # --- the timeline
    h, top = blocks[3]
    y2 = section(c, x, top, W, C.P2["time_label"], C.P2["time_hint"])
    inner_top, inner_bot = y2 - m(4.0), top - h + m(0.5)
    col_gap = m(9.0)
    colw = (W - col_gap) / 2.0
    lab_w = m(11.0)
    rows_n = 8
    rh = (inner_top - inner_bot) / rows_n
    for col, (h0, caption) in enumerate([(7, "MORNING"), (15, "AFTERNOON + EVENING")]):
        sx = x + col * (colw + col_gap)
        text(c, sx + lab_w, inner_top + m(1.6), caption, BOLD, 6.2, FAINT, tracking=m(0.9))
        keys = [f"tl.{h0 + i}" for i in range(rows_n)]
        rows(c, sx, inner_top - m(3.0), colw, rh * rows_n, keys, ns=ns, answers=answers,
             fillable=fillable, font_size=9.4, labels=[f"{h0 + i:02d}" for i in range(rows_n)],
             label_w=lab_w, dash=False)

    footer(c, G, C.P2["footer"])


# --------------------------------------------------------- 03 THE ENERGY MENU
def energy_menu(c, G, ns="p3", fillable=True, answers=None, checks=None):
    answers, checks = answers or {}, checks or set()
    y = header(c, G, index=C.P3["index"], title=C.P3["title"], kicker=C.P3["kicker"],
               page=G["code"])
    W, x = G["cw"], G["x0"]
    blocks = fixed_split(y, G["y1"] + m(9.0),
                         [("fixed", 21.0), ("flex", 1.0), ("fixed", 34.0)], gap=4.0)

    # --- check the battery, then order from the matching row
    h, top = blocks[0]
    box(c, x, top - h, W, h, stroke=ACCENT, fill=None, width=0.9, radius=1.8)
    text(c, x + m(2.8), top - m(5.6), C.P3["match_label"], BOLD, 6.8, ACCENT, tracking=m(0.9))
    colw = (W - m(5.6)) / 3.0
    for i, (key, txt) in enumerate(C.P3["match"]):
        nm = f"match.{key}"
        cxp = x + m(2.8) + i * colw
        cy = top - m(12.4)
        checkbox(c, cxp + m(1.9), cy, 3.6, name=f"{ns}.{nm}", checked=nm in checks)
        text(c, cxp + m(5.8), cy - m(1.4), key.upper(), BOLD, 8.4, INK, tracking=m(0.6))
        text(c, cxp + m(5.8), cy - m(6.6), txt, REG, 6.8, GRAPHITE)

    # --- the menu: two columns, two sections each
    h, top = blocks[1]
    col_gap, row_gap = m(10.0), m(6.0)
    colw = (W - col_gap) / 2.0
    share = (h - row_gap) / 2.0
    order = C.P3["sections"]
    for idx, s in enumerate(order):
        col, rrow = idx % 2, idx // 2
        sx = x + col * (colw + col_gap)
        st = top - rrow * (share + row_gap)
        sb = st - share
        text(c, sx, st - m(3.6), s["title"], BOLD, 9.6, INK, tracking=m(1.0))
        spec_x = sx + tw(s["title"], BOLD, 9.6, m(1.0)) + m(3.2)
        text(c, spec_x, st - m(3.6), s["spec"], ITAL, 6.8, ACCENT)
        yy = paragraph(c, sx, st - m(5.6), s["ideas"], colw, ITAL, 6.5, m(3.0), FAINT,
                       max_lines=1)
        line(c, sx, yy - m(0.6), colw, color=HAIR, width=0.6)
        top_r = yy - m(1.0)
        keys = [f"menu.{s['key']}.{r}" for r in range(s["rows"])]
        rows(c, sx, top_r, colw, top_r - sb, keys, ns=ns, answers=answers, fillable=fillable,
             tick=True, checks=checks, font_size=9.8, max_rh=m(14.6))

    # --- staples + off the menu
    h, top = blocks[2]
    sw = W * 0.46
    box(c, x, top - h, sw, h, stroke=BOX, fill=ACCENT_TINT, width=0.8, radius=1.8)
    text(c, x + m(2.8), top - m(5.2), C.P3["staples_title"], BOLD, 8.6, INK, tracking=m(0.9))
    text(c, x + m(2.8), top - m(5.6), C.P3["staples_spec"], ITAL, 6.4, GRAPHITE,
         align="right", box_w=sw - m(5.6))
    items = C.P3["staples"]
    per_col = (len(items) + 1) // 2
    icw = (sw - m(5.6)) / 2.0
    first = top - m(11.4)
    step = (first - (top - h + m(4.0))) / max(1, per_col - 1) if per_col > 1 else 0
    for i, it in enumerate(items):
        col, rrow = divmod(i, per_col)
        nm = f"staple.{i}"
        cxp = x + m(2.8) + col * icw
        cy = first - rrow * step
        checkbox(c, cxp + m(1.9), cy, 3.4, name=f"{ns}.{nm}", checked=nm in checks)
        text(c, cxp + m(5.6), cy - m(1.2), it, REG, 7.6, INK)
    ox = x + sw + m(10.0)
    ow = W - sw - m(10.0)
    oy = section(c, ox, top, ow, C.P3["off_title"], C.P3["off_hint"], rule_below=False)
    keys = [f"off.{r}" for r in range(C.P3["off_rows"])]
    rows(c, ox, oy - m(1.0), ow, (oy - m(1.0)) - (top - h), keys, ns=ns,
         answers=answers, fillable=fillable, font_size=9.4)

    footer(c, G, C.P3["footer"])


# ----------------------------------------------------------- 04 WEEKLY RESET
def weekly_reset(c, G, ns="p4", fillable=True, answers=None, checks=None):
    answers, checks = answers or {}, checks or set()
    y = header(c, G, index=C.P4["index"], title=C.P4["title"], kicker=C.P4["kicker"],
               page=G["code"])
    W, x = G["cw"], G["x0"]
    blocks = fixed_split(y, G["y1"] + m(9.0),
                         [("fixed", 8.0), ("flex", 1.0), ("fixed", 40.0)], gap=5.0)

    # --- timer
    h, top = blocks[0]
    w_chip = chip(c, x, top, "15 MIN", 5.6)
    text(c, x + w_chip + m(4.0), top - h / 2.0 - m(1.4), C.P4["timer"], ITAL, 8.2, GRAPHITE)

    # --- the fifteen minutes  |  next week at a glance
    h, top = blocks[1]
    left_w = W * 0.545
    rx = x + left_w + m(11.0)
    rw = W - left_w - m(11.0)

    yy = section(c, x, top, left_w, C.P4["steps_label"], "", rule_below=True)
    steps = C.P4["steps"]
    rh = min(m(20.0), (yy - m(1.5) - (top - h)) / len(steps))
    st = yy - m(1.5)
    for i, (mins, ttl, sub) in enumerate(steps):
        nm = f"step.{i}"
        ry = st - rh * (i + 1)
        cy = ry + rh / 2.0
        checkbox(c, x + m(2.1), cy, 4.2, name=f"{ns}.{nm}", checked=nm in checks)
        chip(c, x + m(6.6), cy + m(2.4), f"{mins} MIN", 4.8, color=GRAPHITE, size=6.6)
        text(c, x + m(25.0), cy + m(0.6), ttl, BOLD, 9.0, INK)
        text(c, x + m(25.0), cy - m(4.0), sub, REG, 6.9, FAINT)
        line(c, x, ry, left_w, color=HAIR, width=0.4)
    # use any leftover height for a scratch area rather than empty space
    used_end = st - rh * len(steps)
    rest = used_end - (top - h)
    if rest > m(16.0):
        text(c, x, used_end - m(6.0), "CAUGHT MID-RESET - PARK IT HERE", BOLD, 6.6, FAINT,
             tracking=m(0.8))
        rows(c, x, used_end - m(8.0), left_w, rest - m(8.0), ["scratch.0", "scratch.1"],
             ns=ns, answers=answers, fillable=fillable, font_size=9.0, max_rh=m(13.0))

    yy2 = section(c, rx, top, rw, C.P4["glance_label"], C.P4["glance_hint"])
    days = C.P4["days"]
    rt = yy2 - m(1.5)
    rh2 = min(m(15.5), (rt - (top - h)) / len(days))
    rows(c, rx, rt, rw, rh2 * len(days), [f"glance.{i}" for i in range(len(days))], ns=ns,
         answers=answers, fillable=fillable, font_size=9.6, labels=days, label_w=m(13.0),
         dash=True)

    # --- three wins / one thing to try / what made life harder
    h, top = blocks[2]
    gapw = m(3.0)
    cwid = (W - gapw * 2) / 3.0
    band = [(C.P4["wins_label"], C.P4["wins_hint"], 3, "win"),
            (C.P4["try_label"], C.P4["try_hint"], 2, "try"),
            (C.P4["hard_label"], C.P4["hard_hint"], 2, "hard")]
    for i, (ttl, hint, n, key) in enumerate(band):
        sx = x + i * (cwid + gapw)
        by = top - h
        box(c, sx, by, cwid, h, stroke=BOX, fill=None, width=0.8, radius=1.8)
        text(c, sx + m(2.8), top - m(5.6), ttl, BOLD, 8.0, INK, tracking=m(0.7))
        yyb = paragraph(c, sx + m(2.8), top - m(7.0), hint, cwid - m(5.6), ITAL, 6.2, m(2.7),
                        FAINT, max_lines=2) - m(2.0)
        keys = [f"{key}.{r}" for r in range(n)]
        rows(c, sx + m(2.8), yyb, cwid - m(5.6), yyb - (by + m(2.6)), keys, ns=ns,
             answers=answers, fillable=fillable, font_size=9.2)

    footer(c, G, C.P4["footer"])


RENDERERS = [
    dict(slug="01-brain-dump", name="Brain Dump", fn=brain_dump, ns="p1"),
    dict(slug="02-today", name="Today", fn=today, ns="p2"),
    dict(slug="03-energy-menu", name="Energy Menu", fn=energy_menu, ns="p3"),
    dict(slug="04-weekly-reset", name="Weekly Reset", fn=weekly_reset, ns="p4"),
]
