#!/usr/bin/env python3
"""Spaced-repetition card store for study-booster.

Dates and intervals are computed here, not by the tutor, so the review
schedule stays deterministic. Cards live outside this repository, in the
personal folder: $STUDY_HOME/review/cards.json, where STUDY_HOME defaults to
../personal next to the app folder. STUDY_CARDS overrides the file path.

  cards.py add                 read a JSON array of cards from stdin
  cards.py due [--book B]      cards due today or earlier, oldest first
  cards.py grade ID GRADE      GRADE is again | hard | good
  cards.py list [--concept C]  every card, optionally for one concept
  cards.py stats               counts per box and the next 7 days

Card input for `add`: {"book", "concept", "type": "recall"|"apply", "q", "a"}
"""
import argparse
import json
import os
import sys
from datetime import date, timedelta
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parent.parent
HOME = Path(os.environ.get("STUDY_HOME", APP_ROOT.parent / "personal"))
STORE = Path(os.environ.get("STUDY_CARDS", HOME / "review" / "cards.json"))

# Days until the next review, indexed by box. A new card starts in box 0.
INTERVALS = [1, 3, 7, 14, 30, 60, 120]
GRADES = ("again", "hard", "good")
TYPES = ("recall", "apply")
REQUIRED = ("book", "concept", "type", "q", "a")


def fail(message):
    print(f"error: {message}", file=sys.stderr)
    sys.exit(1)


def load():
    if not STORE.exists():
        return []
    return json.loads(STORE.read_text(encoding="utf-8"))


def save(cards):
    STORE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STORE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(cards, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(STORE)


def parse_day(value):
    try:
        return date.fromisoformat(value) if value else date.today()
    except ValueError:
        fail(f"'{value}' is not a YYYY-MM-DD date")


def emit(value):
    print(json.dumps(value, ensure_ascii=False, indent=2))


def cmd_add(args):
    today = parse_day(args.on)
    try:
        incoming = json.load(sys.stdin)
    except json.JSONDecodeError as exc:
        fail(f"stdin is not valid JSON: {exc}")
    if not isinstance(incoming, list) or not incoming:
        fail("stdin must be a non-empty JSON array of cards")

    cards = load()
    taken = {card["id"] for card in cards}
    created = []
    for index, item in enumerate(incoming):
        missing = [key for key in REQUIRED if not str(item.get(key, "")).strip()]
        if missing:
            fail(f"card {index} is missing {', '.join(missing)}")
        if item["type"] not in TYPES:
            fail(f"card {index} has type '{item['type']}'; use one of {', '.join(TYPES)}")
        prefix = f"{item['book']}-{item['concept']}"
        number = 1
        while f"{prefix}-{number}" in taken:
            number += 1
        card_id = f"{prefix}-{number}"
        taken.add(card_id)
        cards.append({
            "id": card_id,
            "book": item["book"],
            "concept": item["concept"],
            "type": item["type"],
            "q": item["q"],
            "a": item["a"],
            "box": 0,
            "due": (today + timedelta(days=INTERVALS[0])).isoformat(),
            "created": today.isoformat(),
            "lapses": 0,
            "history": [],
        })
        created.append(card_id)
    save(cards)
    emit({"added": created, "first_due": (today + timedelta(days=INTERVALS[0])).isoformat()})


def cmd_due(args):
    today = parse_day(args.on).isoformat()
    due = [
        card for card in load()
        if card["due"] <= today and (not args.book or card["book"] == args.book)
    ]
    due.sort(key=lambda card: (card["due"], card["id"]))
    emit({"today": today, "count": len(due), "cards": due})


def cmd_grade(args):
    today = parse_day(args.on)
    cards = load()
    card = next((c for c in cards if c["id"] == args.id), None)
    if card is None:
        fail(f"no card with id '{args.id}'")

    if args.grade == "again":
        card["box"] = 0
        card["lapses"] += 1
    elif args.grade == "good":
        card["box"] = min(card["box"] + 1, len(INTERVALS) - 1)
    # "hard" keeps the box, so the same interval repeats.

    card["due"] = (today + timedelta(days=INTERVALS[card["box"]])).isoformat()
    card["history"].append({"date": today.isoformat(), "grade": args.grade})
    save(cards)
    emit({"id": card["id"], "grade": args.grade, "box": card["box"],
          "due": card["due"], "lapses": card["lapses"]})


def cmd_list(args):
    cards = [c for c in load() if not args.concept or c["concept"] == args.concept]
    emit({"count": len(cards), "cards": cards})


def cmd_stats(args):
    today = parse_day(args.on)
    cards = load()
    boxes = [0] * len(INTERVALS)
    for card in cards:
        boxes[card["box"]] += 1
    upcoming = {}
    for offset in range(8):
        day = (today + timedelta(days=offset)).isoformat()
        if offset == 0:
            upcoming[day] = sum(1 for c in cards if c["due"] <= day)
        else:
            upcoming[day] = sum(1 for c in cards if c["due"] == day)
    struggling = sorted(
        ({"id": c["id"], "lapses": c["lapses"]} for c in cards if c["lapses"] >= 2),
        key=lambda item: -item["lapses"],
    )
    emit({
        "total": len(cards),
        "due_now": upcoming[today.isoformat()],
        "by_box": {f"box{i} ({INTERVALS[i]}d)": n for i, n in enumerate(boxes)},
        "next_7_days": upcoming,
        "struggling": struggling,
    })


def main():
    parser = argparse.ArgumentParser(description="study-booster review cards")
    sub = parser.add_subparsers(dest="command", required=True)

    def with_date(p):
        p.add_argument("--on", help="pretend today is this YYYY-MM-DD date")
        return p

    with_date(sub.add_parser("add")).set_defaults(run=cmd_add)

    p = with_date(sub.add_parser("due"))
    p.add_argument("--book")
    p.set_defaults(run=cmd_due)

    p = with_date(sub.add_parser("grade"))
    p.add_argument("id")
    p.add_argument("grade", choices=GRADES)
    p.set_defaults(run=cmd_grade)

    p = sub.add_parser("list")
    p.add_argument("--concept")
    p.set_defaults(run=cmd_list)

    with_date(sub.add_parser("stats")).set_defaults(run=cmd_stats)

    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
