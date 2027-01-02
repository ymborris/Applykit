"""One Page Day - tracker files.

Two artefacts, same data:
  * a plain UTF-8 CSV  - the canonical file. Opens anywhere, copies anywhere.
  * an .xlsx convenience copy - friendly headers, dropdowns for the battery and
    yes columns, a menu bank to steal ideas from, and a read-me sheet.

There is deliberately no formula that computes a streak, a score, or a
percentage. The most useful thing the tracker does is show a pattern, not a
verdict, and the fastest way to kill that is a number at the top of the sheet.
"""

from __future__ import annotations

import csv
import os

from openpyxl.utils import get_column_letter

import content as C
import examples as E

MENU_BANK = [
    ("Starters - 2 to 10 min, no prep", [
        "a glass of water", "one song, out loud", "two minute kitchen reset",
        "step outside and come back in", "reply to the one text", "stretch the neck and shoulders",
        "make the bed badly", "five minutes of tidying one surface", "cold water on the face",
        "step on the balcony / out the front door", "write the worry down and close the notebook",
        "pet the animal", "one page of anything", "sit in the sun for five minutes",
    ]),
    ("Mains - 20 to 45 min, the good stuff", [
        "the long walk with a podcast", "cooking something properly", "the hobby, hands on it",
        "the hard conversation, scheduled", "the project, one file open", "a real shower",
        "gym, swim, class", "a lift, one floor at a time", "bike ride", "gardening, even ten minutes",
        "playing music badly", "writing something nobody will read", "a long phone call with a friend",
        "the deep clean of one drawer",
    ]),
    ("Sides - rides along with something else", [
        "a call while folding laundry", "audiobook while commuting", "planning while washing up",
        "a podcast while walking the dog", "voice notes while cleaning", "an album while cooking",
        "language app in the queue", "thinking time in the shower",
    ]),
    ("Desserts - comfort, with a timer", [
        "scrolling, twenty minutes, timer on", "one episode", "something sweet", "a nap",
        "a game", "the comfort rewatch", "social media with a friend on it", "a long bath",
        "the big breakfast", "a film in the afternoon",
    ]),
    ("Off the menu - costs more than it gives", [
        "news after nine", "email in bed", "the group chat at 11pm", "one more episode at 1am",
        "shopping for things not needed", "re-reading the message you already sent",
        "the third coffee", "saying yes to the thing you already said no to",
        "doom-scrolling standing at the kettle",
    ]),
]

BATTERY = ["low", "some", "good"]
YES = ["yes"]


def write_csv(path: str, rows=None, header=None):
    rows = rows if rows is not None else []
    header = header or [h for _, h, _ in C.TRACKER_COLUMNS]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh, lineterminator="\r\n")
        w.writerow(header)
        for r in rows:
            w.writerow(r)
    return path


def fit_header(ws, heads, widths):
    """Give every column a real width and the header row enough height that each
    heading shows fully when the file opens. Excel does not auto-fit wrapped
    header text, so a 7-char column holding "Weekly reset?" shows a clipped stub
    until the buyer drags every border by hand - which is not acceptable."""
    lines = 1
    for head, wd in zip(heads, widths):
        per = max(4.0, wd - 1.0)              # usable characters in the column
        words, cur = str(head).split(), ""
        n = 1
        for word in words:
            trial = (cur + " " + word).strip()
            if len(trial) <= per or not cur:
                cur = trial
            else:
                n += 1
                cur = word
        lines = max(lines, n)
    for i, wd in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = wd
    ws.row_dimensions[1].height = max(30.0, lines * 11.5 + 10.0)
    ws.freeze_panes = "A2"
    return lines


def write_xlsx(path: str):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.worksheet.datavalidation import DataValidation

    teal = "215C54"
    ink = "141618"
    grey = "6B6F72"
    tint = "EEF4F2"
    F = lambda **kw: Font(name="Verdana", **kw)  # noqa: E731

    wb = Workbook()

    # ---- read me
    ws = wb.active
    ws.title = "Read me"
    ws.sheet_view.showGridLines = False
    ws.column_dimensions["A"].width = 2
    ws.column_dimensions["B"].width = 96
    ws["B2"] = "ONE PAGE DAY - TRACKER"
    ws["B2"].font = F(bold=True, size=14, color=ink)
    ws["B3"] = "Optional. The four pages work without it."
    ws["B3"].font = F(italic=True, size=10, color=grey)
    r = 5
    for line in C.TRACKER_README[1:]:
        if not line:
            r += 1
            continue
        ws.cell(row=r, column=2, value=line).font = F(size=9.5, color=ink if not line.startswith(" ") else grey)
        r += 1
    r += 1
    ws.cell(row=r, column=2, value="COLUMN GUIDE").font = F(bold=True, size=10, color=teal)
    r += 1
    for key, head, note in C.TRACKER_COLUMNS:
        ws.cell(row=r, column=2, value=f"{head}  -  {note or 'free text, one line'}").font = \
            F(size=9, color=grey)
        ws.cell(row=r, column=2).alignment = Alignment(wrap_text=True, vertical="top")
        r += 1

    # ---- tracker
    ws = wb.create_sheet("Tracker")
    ws.sheet_view.showGridLines = False
    heads = [h for _, h, _ in C.TRACKER_COLUMNS]
    thin = Side(style="thin", color="D8DBDC")
    for i, h in enumerate(heads, start=1):
        cell = ws.cell(row=1, column=i, value=h)
        cell.font = F(bold=True, size=9, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor=teal)
        cell.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
        cell.border = Border(bottom=thin)

    widths = [13, 9, 10, 10, 27, 8.6, 27, 8.6, 27, 8.6, 13, 27, 11, 11, 12, 34]
    fit_header(ws, heads, widths)

    # blank on purpose: rows 2-40 are ruled and empty, dropdowns run to row 400,
    # and the worked week lives on its own sheet so nobody has to delete a
    # stranger's life before they can use the file.
    for r in range(2, 42):
        for i in range(1, len(heads) + 1):
            cell = ws.cell(row=r, column=i)
            cell.border = Border(bottom=thin)
            cell.alignment = Alignment(vertical="center", wrap_text=False)
    ws.cell(row=43, column=1,
            value="Rows 2-41 are ruled and empty. The dropdowns run to row 400 - type over, "
                  "delete, or add rows freely."
            ).font = F(size=8, italic=True, color="9AA0A2")

    dv_b = DataValidation(type="list", formula1='"%s"' % ",".join(BATTERY), allow_blank=True)
    dv_y = DataValidation(type="list", formula1='"yes"', allow_blank=True)
    ws.add_data_validation(dv_b)
    ws.add_data_validation(dv_y)
    for col in ("C", "D"):
        dv_b.add(f"{col}2:{col}400")
    for col in ("F", "H", "J", "M", "N", "O"):
        dv_y.add(f"{col}2:{col}400")

    # ---- worked week, on its own sheet so the blank file stays blank
    ws = wb.create_sheet("Example week")
    ws.sheet_view.showGridLines = False
    for i, h in enumerate(heads, start=1):
        cell = ws.cell(row=1, column=i, value=h)
        cell.font = F(bold=True, size=9, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor=teal)
        cell.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
    fit_header(ws, heads, widths)
    for r, row in enumerate(E.TRACKER_WEEK, start=2):
        for i, v in enumerate(row, start=1):
            cell = ws.cell(row=r, column=i, value=v)
            cell.font = F(size=9, italic=True, color=grey)
            cell.alignment = Alignment(vertical="center", wrap_text=False)
    ws.cell(row=len(E.TRACKER_WEEK) + 3, column=1,
            value="One week, filled in by hand. Note the blank Wednesday and the duplicate: a "
                  "missed day and a doubled day are both part of the record."
            ).font = F(size=8, italic=True, color="9AA0A2")

    # ---- menu bank
    ws = wb.create_sheet("Menu bank")
    ws.sheet_view.showGridLines = False
    ws.column_dimensions["A"].width = 2
    ws.column_dimensions["B"].width = 34
    ws.column_dimensions["C"].width = 52
    ws["B2"] = "MENU BANK - steal from it, then cross most of it out"
    ws["B2"].font = F(bold=True, size=12, color=ink)
    ws["C3"] = "Not a checklist. Copy what fits your life into page 03 and leave the rest."
    ws["C3"].font = F(italic=True, size=9, color=grey)
    r = 5
    for title, items in MENU_BANK:
        ws.cell(row=r, column=2, value=title).font = F(bold=True, size=10, color=teal)
        r += 1
        for it in items:
            ws.cell(row=r, column=3, value=it).font = F(size=9, color=ink)
            r += 1
        r += 1

    os.makedirs(os.path.dirname(path), exist_ok=True)
    wb.save(path)
    return path


def write_sample_csv(path: str):
    return write_csv(path, rows=E.TRACKER_WEEK, header=E.TRACKER_HEADER)
