"""One Page Day - all customer-facing copy in one place.

Kept separate from the renderers so `verify.py` can lint every string for the
claims policy (no medical advice, no streak language, no motivational fluff)
without touching layout code.
"""

BRAND = "One Page Day"
VERSION = "1.0"
TAGLINE = "Four undated pages. No app. No streaks. No guilt."

# The only contact details that may be printed anywhere in the product. There is
# no product website, so there is deliberately no site variable: nothing in the
# pages, the guide, the licence or the store copy prints a URL. verify.py fails a
# build that introduces one.
BRAND_EMAIL = "support@ymlux.shop"
SUPPORT_LINE = "Support: " + BRAND_EMAIL

# --------------------------------------------------------------------------
# planner pages
# --------------------------------------------------------------------------
P1 = dict(
    index="01",
    title="BRAIN DUMP",
    kicker=("Everything currently living in your head, onto one page. Not sorted, not "
            "ranked, not pretty. Sorting is a separate job and you are allowed to skip it."),
    steps=[
        ("1", "Write everything", "open loops, errands, worries, ideas, one-word scribbles"),
        ("2", "Do not sort", "no categories, no order, no tidy handwriting"),
        ("3", "Stop at the timer", "five minutes is the whole exercise"),
    ],
    timer="Set a 5 minute timer. Half a page full counts as finished.",
    triage_label="TRIAGE - after the timer stops",
    triage=[
        ("TODAY", "maximum three", "move them onto page 02"),
        ("THIS WEEK", "when it can actually happen",
         "keep here until the Weekly Reset; only timed items go to the page 04 glance"),
        ("NOT NOW", "still written down", "it stays here so your head can let go"),
    ],
    aside="First time? Open the Start-Here guide first - boxes, arrows and scribbles all count",
    footer="Nothing on this page expires. What you did not move is parked, not dropped.",
)

P2 = dict(
    index="02",
    title="TODAY",
    kicker=("Three things and a rough shape of the day. That is the whole page - the rest of "
            "the space is for your handwriting, not my questions."),
    battery_label="BATTERY NOW",
    battery=["low", "some", "good"],
    day_field="DAY",
    date_field="DATE",
    big_label="THE BIG THREE",
    big_hint="If these happen, today counts as done. Everything else is surplus.",
    small_label="SMALL & QUICK",
    small_hint="Under five minutes each. Zero of these is still a good day.",
    time_label="THE DAY, HOUR BY HOUR",
    time_hint="Mark only the hours that need a time. The empty ones are not empty - they are slack.",
    times_24=True,
    footer="A missed day costs you a day, not the system. Turn the page and start again.",
)

P3 = dict(
    index="03",
    title="THE ENERGY MENU",
    kicker=("What people call a dopamine menu, sorted by what it costs you rather than what it "
            "fixes. Check your battery, then pick from the section that matches it."),
    match_label="MATCH THE SECTION TO THE BATTERY",
    match=[
        ("low", "Starters + Sides only, ten minutes max"),
        ("some", "one Main, or two Starters stacked"),
        ("good", "a Main plus one thing you normally avoid"),
    ],
    sections=[
        dict(key="starters", title="STARTERS",
             spec="2 to 10 min - no prep, no permission",
             ideas="ideas: a glass of water, one song, a two minute tidy, step outside, send the one text back",
             rows=4),
        dict(key="mains", title="MAINS",
             spec="20 to 45 min - the good stuff",
             ideas="ideas: a real walk, cooking properly, the hobby, the hard conversation, the project",
             rows=4),
        dict(key="sides", title="SIDES",
             spec="rides along with something else",
             ideas="ideas: a call while folding laundry, podcast while washing up, audiobook on the bus",
             rows=4),
        dict(key="desserts", title="DESSERTS",
             spec="comfort. allowed. with a timer.",
             ideas="ideas: scrolling, one episode, something sweet, a nap, a game",
             rows=4),
    ],
    staples_title="STAPLES",
    staples_spec="not optional, not impressive",
    staples=["drank water", "ate something real", "moved for 5 min", "got outside",
             "daylight on my face", "slept enough"],
    off_title="OFF THE MENU",
    off_hint="not banned - just the things that cost more than they give",
    off_rows=3,
    footer="This is a menu, not a prescription. Ordering dessert is a legitimate choice.",
)

P4 = dict(
    index="04",
    title="WEEKLY RESET",
    kicker=("Once a week, fifteen minutes, on the day that works for you. Sunday evening is not "
            "a requirement and this is the only page you may skip without making it up later."),
    timer="Set a 15 minute timer. When it beeps you are finished, even with empty boxes.",
    steps_label="THE FIFTEEN MINUTES",
    steps=[
        ("1", "Clear one surface", "a desk, a counter, one browser window, the pile"),
        ("2", "Dump the leftovers", "every unfinished scrap onto page 01"),
        ("3", "Pick the three", "for next week, not for your whole life"),
        ("4", "Set up day one", "bag packed, clothes out, one thing on the desk"),
        ("5", "Close the week", "read your three picks back once, then stop"),
    ],
    glance_label="NEXT WEEK AT A GLANCE",
    glance_hint="One line per day. Only what actually has a time attached.",
    days=["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"],
    wins_label="THREE WINS",
    wins_hint="messy counts. finished things count. so do things you decided to drop.",
    try_label="ONE THING TO TRY",
    try_hint="smaller than you think",
    hard_label="WHAT MADE LIFE HARDER",
    hard_hint="one sentence. facts, not blame.",
    footer="Skipping a week costs you nothing. The pages are undated on purpose.",
)

PAGES = [P1, P2, P3, P4]

# --------------------------------------------------------------------------
# tracker
# --------------------------------------------------------------------------
TRACKER_COLUMNS = [
    # key, column header, what goes in it
    ("date_written", "Date (optional)", "write it or leave it - the pages are undated, so is this"),
    ("day_label", "Day", "Mon, Tue, Wednesday, 'the bad one' - whatever you want to call it"),
    ("energy_am", "AM battery", "low / some / good"),
    ("energy_pm", "PM battery", "low / some / good"),
    ("big_1", "Big three 1", "the first thing from page 02"),
    ("big_1_done", "1 done?", "yes, or blank"),
    ("big_2", "Big three 2", ""),
    ("big_2_done", "2 done?", "yes, or blank"),
    ("big_3", "Big three 3", ""),
    ("big_3_done", "3 done?", "yes, or blank"),
    ("small_done", "Small & quick", "how many, or what"),
    ("menu_item", "Menu item", "the thing you actually ordered from page 03"),
    ("brain_dump", "Brain dump?", "yes, or blank"),
    ("weekly_reset", "Weekly reset?", "yes, on the reset row only"),
    ("moved", "Moved / outside?", "yes, or blank"),
    ("note", "Note", "one line, whatever it was"),
]

TRACKER_README = [
    "One Page Day - tracker",
    "",
    "This file is optional. The pages work on their own.",
    "It exists for the days you want to see a pattern instead of a verdict.",
    "",
    "Rules:",
    "  1. One row per day. Skip days. Blank rows are not failures, they are just days you did not write.",
    "  2. 'yes' or blank is enough in the yes columns. No scores, no percentages.",
    "  3. Do not add a streak counter. If you do, that is your call, not the product's.",
    "  4. Look back once a week at most, on the Weekly Reset page, and only for one question:",
    "     what repeated, and was that information or was that a verdict?",
    "",
    "Format: plain UTF-8 CSV, comma separated, opens in Excel, Numbers, Google Sheets, LibreOffice,",
    "or a text editor. Nothing here is locked into a service. Copy it anywhere. Keep your own backup.",
    "",
    "The Tracker sheet is blank - nothing of mine for you to delete before you start. The worked",
    "week sits on its own sheet (Example week) and the menu bank on a fourth (Menu bank).",
]

# --------------------------------------------------------------------------
# setup guide
# --------------------------------------------------------------------------
GUIDE_TITLE = "START HERE"
GUIDE_SUBTITLE = "Fifteen minutes to set up. Two minutes a day to run."

GUIDE_INTRO = (
    "You have four pages, one tracker and one example week. That is the entire product. "
    "There is nothing to install, no account to make, and nothing that stops working when a "
    "company changes its pricing. If you lose these files, print them again. If you fill one "
    "page, keep the page. Nothing here is designed to be thrown away at midnight."
)

GUIDE_RULES = [
    ("Three things is the cap.",
     "Not five. The page has three boxes because a fourth box turns a list into a queue, "
     "and a queue is what you were trying to get out of."),
    ("Undated on purpose.",
     "No page has a printed date. Write one if you want it, or never write one. A Tuesday "
     "sheet used on Thursday is not broken - it is the same Tuesday, and that is fine."),
    ("Completion is not the metric.",
     "A page with two boxes ticked and the rest empty is a page you used. Empty usually means "
     "you did not need the box today, which is information, not a verdict."),
    ("The system is the pages, not the routine.",
     "If you only ever fill page 01 and never page 04, you are using the product correctly."),
]

GUIDE_PRINT = [
    "A4 or US Letter, both included. Pick the size your printer and your country use, "
    "then print from that folder only. Same layout, same boxes, slightly different margins.",
    "Print settings: scale 100% or 'Actual size'. Do not use 'Fit to page' - it shrinks the "
    "writing space and the boxes start drifting off the edge on some printers.",
    "Plain 80gsm copy paper is the target. No heavy card stock, no colour needed. The pages "
    "are built to be cheap to reprint, because reprinting them is the intended use.",
    "Print one of each to start: four sheets. Not a pad, not a year's supply. Four sheets.",
    "Two-sided printing is fine but not required. Each page works alone, so do not waste "
    "toner pairing them up.",
]

GUIDE_MINUTES = [
    ("0:00", "Print", "Four pages, one of each. Get them out of the printer and into the same stack."),
    ("2:00", "Brain dump, once, now", "Page 01. Set a five minute timer. Everything out, no sorting."),
    ("7:00", "Triage", "Still on page 01: three items to TODAY, a handful to THIS WEEK, leave the rest."),
    ("10:00", "Fill today", "Page 02. Day label, three boxes, the two or three hours that have a time."),
    ("12:00", "Build the menu", "Page 03. Four rows, one item each. Imperfect is the point; you add to it."),
    ("15:00", "Stop", "Put the Weekly Reset page aside. You do not need it until next reset."),
]

GUIDE_LOOP = [
    ("Morning - 2 minutes", "Page 02. Battery box, three things, any hours with a real time. Nothing else."),
    ("Midday - 30 seconds", "Tick what happened. Cross out what is no longer happening. Close the page."),
    ("Evening - 1 minute", "Page 01 for thirty seconds to dump what is still buzzing, then stop."),
    ("Weekly - 15 minutes", "Page 04, on the day you choose, once. Timer on, boxes empty at the beep."),
]

GUIDE_FALLING = [
    ("You skipped three days.", "Do not catch up. Catching up is how planners kill themselves. "
     "Print one fresh page 02, or turn the sheet over, and start with today's three."),
    ("You skipped two weeks.", "Page 04 is the restart, not page 02. Fifteen minutes, timer on. "
     "You do not owe the tracker any rows."),
    ("The brain dump is full.", "That is the page doing its job. New sheet, and anything still on "
     "the old one that matters moves across. Everything else was noise."),
    ("You filled every box and felt worse.", "The pages are not a report card. Cut the Big Three "
     "to one box, mentally, and use the rest of the page as scratch paper."),
]

GUIDE_ON_SCREEN = [
    "Every page is fillable. Open the PDF in a free viewer - Adobe Acrobat Reader, Preview on a "
    "Mac, Foxit, Sumatra, or your browser - and type straight into the boxes. Tick the check "
    "boxes with a click.",
    "Typing on screen and printing at the end works too: fill page 02 on your phone in the morning, "
    "print it when you get to a printer, tick things by hand.",
    "The files are ordinary PDFs. They will not expire, they do not call home, and they will open "
    "in ten years.",
    "Fill once, print a copy for the fridge, keep the digital one for tomorrow. Nothing is locked "
    "to a single device.",
]

GUIDE_FAQ = [
    # wording is contractual - the same sentence appears in the Gumroad listing.
    ("Will there be an app?",
     "A local-first companion app is planned as an optional upgrade. The printable/spreadsheet "
     "system is complete on its own — you'll never need a subscription to use v1. V1 buyers "
     "receive free updates to these files and early-bird pricing for the app when it launches. "
     "No release date is promised."),
    ("Why no dates, numbers, or habit tracking?",
     "Because the failure mode of every planner you have abandoned was a blank box with a date "
     "next to it. Undated pages cannot be missed."),
    ("What makes this different from a free printable?",
     "It is the loop, not the boxes: the brain dump feeds three items, three items feed the day, "
     "the menu feeds the day when the day will not run, and the reset feeds the week. Four pages "
     "designed against each other, and built so that a skipped day costs you nothing."),
    ("Can I resell or share it?",
     "You can gift it, one person at a time: send them the original files, charge nothing, and keep "
     "it private. No resale, no bundles, no posting the files where anyone can download them. Full "
     "licence terms are at the back of this guide. The licence below is the authority; this answer "
     "is the short version of it."),
    ("My handwriting is illegible.",
     "Then use the on-screen fields, or write single words, or use the tracker instead of the "
     "pages. None of these is the wrong way to use it."),
    ("Is this ADHD advice?",
     "No. It is a planning tool built for busy and overwhelmed adults, including people with ADHD. "
     "It is not medical or psychological advice, and it does not diagnose, treat, or cure anything."),
]

GUIDE_DISCLAIMER = (
    "One Page Day is a planning tool. It is not medical advice, psychological advice, therapy, "
    "diagnosis, or treatment, and it is not a substitute for any of them. It makes no claim to "
    "treat, alleviate, or cure any condition, including ADHD. Any mention of energy, battery "
    "levels, or dopamine in this product is plain-language vocabulary for choosing activities, "
    "not a scientific claim or a measurement. If something in your life is genuinely unmanageable, "
    "a piece of paper is not the answer and a qualified professional is."
)

GUIDE_LICENSE = [
    "Personal use licence, version 1.0.",
    "",
    "You may: print unlimited copies for your own use; fill the pages on screen; keep the files on",
    "any device you own; adapt the pages for your own brain (add a box, delete a box, change the",
    "words); send the original files to one person at a time, for free, as a private gift.",
    "",
    "You may not: resell, rent, or give these files away as your own product; post them anywhere",
    "the public can download them (a drive, a group, a template site, a freebie giveaway); include",
    "them in a bundle, course, template shop, or membership; remove the branding or this licence",
    "from the pages; reproduce the pages inside another commercial product without permission.",
    "",
    "Make a working copy for your own use and the licence stays with the original.",
    SUPPORT_LINE,
]

GUIDE_CREDITS = (
    f"One Page Day v{VERSION} - four undated pages, one tracker, one example week, and this "
    "guide. A4 and US Letter, fillable and print-ready, in open formats. Built for people who "
    "keep abandoning complicated planners."
)

# --------------------------------------------------------------------------
# guide extras (added after the first layout pass so the pages fill properly)
# --------------------------------------------------------------------------
GUIDE_MINI = (
    "In one line: dump it on page 01, pick three on page 02, order from page 03 when the day "
    "will not start, reset for fifteen minutes on page 04. If you only ever do the first two, "
    "that is still a working system."
)

GUIDE_MANIFEST = [
    ("01-Setup-Guide", "This guide, A4 and US Letter. Open it first: it is fifteen minutes and it "
     "is the only file that tells you which page to use, and when."),
    ("02-Pages-A4", "The four planner pages, A4: brain dump, today, energy menu, weekly reset. Each "
     "fillsable on screen and printable, plus All-Four-Pages-A4.pdf for one print job."),
    ("03-Pages-US-Letter", "The same four planner pages on US Letter, same names, plus "
     "All-Four-Pages-Letter.pdf."),
    ("04-Example-Week", "Every page filled in for one filled, deliberately incomplete example week "
     "(one blank day, one duplicate day on purpose), plus that week as a CSV."),
    ("05-Tracker", "Optional. One-Page-Day-Tracker.csv and .xlsx - a blank one-row-per-day sheet "
     "with dropdowns for low / some / good and yes, a worked week on its own sheet, and a 55-item "
     "menu bank to copy page 03 from."),
    ("License.txt", "What you may and may not do with these files. Short."),
]

GUIDE_MODES = [
    ("The minimum",
     "Page 02 every morning. Three boxes, nothing else. This is the version that survives a bad "
     "month, and it is not a worse version of the product."),
    ("The full loop",
     "Page 01 to empty the head, then the triage boxes to pick what is real, then page 02 for the "
     "three. Page 03 sits out by the door for the hours where nothing will start, page 04 once a "
     "week. An evening page 01 is a top-up, not a second ritual: three lines is enough."),
]

GUIDE_FREQUENCY = [
    ("Page 01 - Brain Dump",
     "When the head is loud, not on a schedule. Most people use it once, and again in the evening "
     "only as a top-up. Five minutes with a timer."),
    ("Page 02 - Today",
     "Every morning it gets used. One page a day, printed or filled on screen. Miss a day and the "
     "page does not care."),
    ("Page 03 - Energy Menu",
     "Build it once, then keep it. Do not reprint it every day: tick the same sheet all week, keep "
     "it on the fridge, and rewrite it only when the list stops sounding like you."),
    ("Page 04 - Weekly Reset",
     "Once a week, fifteen minutes, whichever day actually works. Sunday evening is not a rule."),
    ("The tracker",
     "Optional, one row on the days you used the pages. Blank days stay blank. Look at it once a "
     "week at most, never daily."),
]

GUIDE_TROUBLE = [
    ("Boxes are cut off at the edge",
     "The printer is scaling. Pick Actual size or 100% and switch off Shrink to fit. From a phone, "
     "print the file itself rather than a preview."),
    ("Only one page came out",
     "The print range is set to the current page. Choose all pages, one page per sheet."),
    ("The whole page looks small",
     "Two-up or four-up is on. The writing space is the product - one page per sheet, always."),
    ("Grey areas print patchy",
     "Expected on a cheap mono laser. The pages use hairlines and tiny tints on purpose, so the "
     "worst case is still a clean, readable sheet."),
    ("I want to type on my phone",
     "Adobe Acrobat Reader is free on iOS and Android and edits the fields. Browser viewers often "
     "let you type but not save, so print from the file when you need a copy."),
]
