"""One Page Day - the worked example ("a real week, deliberately incomplete").

Rendered into the Example Week PDFs and written as example rows in the tracker.
The point of the example is that it is *not* a perfect week: one day has no
row at all, two of the Big Three went undone, and the reset happened on a Sunday
because that is when there was fifteen minutes.

Keys are the short field keys used by pages.py (namespaced automatically).
"""

# ------------------------------------------------------------------ page 01
P1 = dict(
    answers=dict(
        _items=[
            "call the dentist back", "grid bill - is it due?? check", "birthday gift for Mo",
            "the email to Rachel I started on Friday", "wash the blue towel",
            "the damp in the spare room - message the landlord", "tax folder, eventually",
            "vet booking for the dog", "cancel the gym I never use", "bin bags",
            "school emails: 3 unread", "the shelf bracket is on the floor again",
            "bed before midnight. once.", "idea: the Saturday walk, the long one",
            "passport photos", "return the library book", "why is the sink so slow",
            "text Mum back", "boiler quote", "the cable drawer",
            "one appointment for me, not for the house", "dark load of laundry",
        ],
        **{
            "triage.0.0": "Rachel email - draft only",
            "triage.0.1": "grid bill: check the date",
            "triage.0.2": "bin bags + library book",
            "triage.1.0": "dentist call",
            "triage.1.1": "vet booking",
            "triage.1.2": "boiler quote",
            "triage.2.0": "cancel the gym",
            "triage.2.1": "the shelf bracket",
            "triage.2.2": "passport photos",
        },
    ),
    checks=set(),
)

# ------------------------------------------------------------------ page 02
P2 = dict(
    answers=dict(
        day="WED", date="12 Mar",
        **{
            "big.0": "Rachel email - draft it, send at 4",
            "big.1": "grid bill: find the date, set the debit",
            "big.2": "bin bags + library book, one walk",
            "small.0": "towel off the floor",
            "small.1": "the 3 school emails",
            "small.2": "",
            "tl.7": "school run",
            "tl.9": "grid bill, 20 min timer",
            "tl.11": "Rachel draft",
            "tl.12": "lunch outside, no screen",
            "tl.13": "meetings, both avoidable",
            "tl.15": "early pick-up",
            "tl.16": "the walk: bags, bins, book",
            "tl.18": "pasta. not cooking.",
            "tl.20": "lights low, shower",
            "tl.21": "the boring book, in bed",
        },
    ),
    checks={"bat.some", "big.done.0", "big.done.1"},
)

# ------------------------------------------------------------------ page 03
P3 = dict(
    answers={
        "menu.starters.0": "one song, shoes on, out the door",
        "menu.starters.1": "the two minute kitchen reset",
        "menu.starters.2": "reply to the one text",
        "menu.starters.3": "water and something salty, then sit",
        "menu.mains.0": "the long walk with the good podcast",
        "menu.mains.1": "bench hour - the thing with my hands",
        "menu.mains.2": "cook once, eat twice",
        "menu.mains.3": "the spreadsheet I keep not-opening",
        "menu.sides.0": "a call while the laundry folds itself",
        "menu.sides.1": "audiobook on the bus",
        "menu.sides.2": "plan the week while washing up",
        "menu.desserts.0": "scrolling - twenty minutes, timer on",
        "menu.desserts.1": "one episode after dinner",
        "menu.desserts.2": "the big Sunday nap",
        "off.0": "news after nine",
        "off.1": "email in bed",
        "off.2": "the group chat at 11pm",
    },
    checks={
        "match.some",
        "menu.starters.0", "menu.starters.2", "menu.mains.0", "menu.desserts.0",
        "staple.0", "staple.1", "staple.2", "staple.3", "staple.4",
    },
)

# ------------------------------------------------------------------ page 04
P4 = dict(
    answers={
        "glance.0": "school play 2pm - out by 1:15",
        "glance.1": "dentist 8:15, then work",
        "glance.2": "",
        "glance.3": "Rachel deadline - use Monday's draft",
        "glance.4": "early finish, collect on time",
        "glance.5": "the long walk with Mo, 11am",
        "glance.6": "nothing booked. on purpose.",
        "win.0": "shipped the ugly version of the report",
        "win.1": "walked four days out of seven",
        "win.2": "asked for the extension instead of hiding",
        "try.0": "phone in the hall from 9pm - one night, not the week",
        "try.1": "",
        "hard.0": "two late meetings on Tuesday took out Wednesday too",
        "hard.1": "",
    },
    checks={"step.0", "step.1", "step.3"},
)

EXAMPLE = {"p1": P1, "p2": P2, "p3": P3, "p4": P4}

# ------------------------------------------------------------------ tracker
TRACKER_HEADER = [
    "Date (optional)", "Day", "AM battery", "PM battery", "Big three 1", "1 done?",
    "Big three 2", "2 done?", "Big three 3", "3 done?", "Small & quick", "Menu item",
    "Brain dump?", "Weekly reset?", "Moved / outside?", "Note",
]

TRACKER_WEEK = [
    ["10 Mar", "Mon", "low", "some", "draft the Rachel email", "yes", "book the dentist", "yes",
     "laundry, an actual load", "", "2", "the two minute kitchen reset", "yes", "", "yes",
     "started at 7am and still behind. fine."],
    ["11 Mar", "Tue", "some", "low", "grid bill: check the date", "yes", "report - section 2",
     "", "call the plumber back", "", "0", "the spreadsheet I keep not-opening", "", "",
     "yes", "two late meetings ate the afternoon"],
    ["", "Wed", "", "", "", "", "", "", "", "", "", "", "", "", "",
     "no row for this day. it happened."],
    ["12 Mar", "Wed", "some", "some", "Rachel email - draft it, send at 4", "yes",
     "grid bill: set the debit", "yes", "bin bags + library book", "yes", "2",
     "the long walk with the good podcast", "yes", "", "yes",
     "the walk counted twice - errand and fuel"],
    ["13 Mar", "Thu", "good", "some", "report section 2", "yes", "plumber called back", "",
     "vet booking", "yes", "3", "bench hour", "yes", "", "yes", ""],
    ["14 Mar", "Fri", "low", "low", "shrink the meeting list", "yes", "text Mum back", "yes",
     "", "", "1", "one song, shoes on, out the door", "yes", "", "yes",
     "early finish, collected on time - that was the win"],
    ["16 Mar", "Sun", "", "", "", "", "", "", "", "", "", "", "yes", "yes", "yes",
     "reset on Sunday instead of Monday. nobody was harmed."],
]
