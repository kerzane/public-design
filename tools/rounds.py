"""Runs photo rounds: each one improves a site's model a little from street photos.

A round reads facades, drained water and paving not yet read, then lets the model edit what is
there. It is written to web/rounds/<site key>.json, which the site applies on top of the model.

  python3 tools/rounds.py --pending              how many sites are due (no keys needed)
  python3 tools/rounds.py [--site NAME]          run a round where due (or for the named site)
  python3 tools/rounds.py --trial --site NAME    publish nothing; pictures in trial/
"""
import argparse, datetime, json, pathlib, time

from read import ANSWERS, Model, Photos, Unavailable, api, reading

OUT = pathlib.Path(__file__).resolve().parent.parent / "web" / "rounds"
# A little under 6 hours, so that a late start does not push a site back by an hour each time.
EVERY = datetime.timedelta(hours=5, minutes=40)
# Anyone with the address can add a site, so what one run can cost is capped here.
SITES_A_RUN = 3


def now():
    return datetime.datetime.now(datetime.timezone.utc)


def stored(key):
    path = OUT / f"{key}.json"
    return json.loads(path.read_text()) if path.exists() else {"rounds": []}


def due(name=None):
    """Sites with a model that are due a round, those without one first, then the longest waiting."""
    found = []
    for site in api("sites")["sites"]:
        title = site["properties"]["name"]
        if name and title != name:
            continue
        ring = site["geometry"]["coordinates"][0][:-1]
        answer = api("baseline", {"ring": ring, "mode": "read", "round": 0})
        if "round" not in answer:
            continue  # no measured model yet
        rounds = stored(answer["key"])["rounds"]
        last = rounds[-1]["made"] if rounds else ""
        if name or not last or now() - datetime.datetime.fromisoformat(last) >= EVERY:
            found.append((last, title, ring, answer["key"]))
    return [f[1:] for f in sorted(found, key=lambda f: f[0])]


def run(title, ring, key, ai, keep=None):
    from edit import editing
    model = api("baseline", {"ring": ring, "mode": "read"})
    if not model.get("round"):
        # The first round starts from the measured model with its mapped street detail.
        model = api("baseline", {"ring": ring, "mode": "upgrade", "tier": 3})
    model = model["model"]
    history = stored(key)
    number = len(history["rounds"]) + 1
    photos = Photos(ring)
    print(title, "round", number, "photos", len(photos.all))
    buildings, place, tried = reading(model, photos, ai, history["rounds"])
    # So that the edit pass sees this round's facades.
    for found in buildings:
        x, y = photos.xy(*found["at"])
        for b in model["buildings"]:
            middle = [sum(p[i] for p in b["p"]) / len(b["p"]) for i in (0, 1)]
            if not b.get("face") and abs(middle[0] - x) < 4 and abs(middle[1] - y) < 4:
                b["face"] = found["face"]
    used = {p for r in history["rounds"] for p in r.get("photos", [])}
    edits, picked = editing(model, photos, ai, used, number, keep)
    if not edits.pop("answered", False) and not buildings and not tried:
        print("no usable answer, so no round is recorded")
        return
    record = {"made": now().isoformat(timespec="seconds"), "model": ai.name, "buildings": buildings, "place": place, "tried": tried,
              "add": edits["add"], "change": edits["change"], "remove": edits["remove"], "photos": picked,
              "by": sorted({photos.all[p]["by"] for p in picked} | {n for b in buildings for n in b["by"]})}
    print(title, "round", number, "read", len(buildings), "added", len(edits["add"]), "changed", len(edits["change"]),
          "removed", len(edits["remove"]), "refused", edits["refused"])
    if keep:
        (keep / "round.json").write_text(json.dumps(record, indent=1))
    else:
        OUT.mkdir(exist_ok=True)
        history["rounds"].append(record)
        (OUT / f"{key}.json").write_text(json.dumps(history) + "\n")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--pending", action="store_true")
    parser.add_argument("--trial", action="store_true")
    parser.add_argument("--site")
    args = parser.parse_args()
    todo = due(args.site or None)[: 1 if args.trial else SITES_A_RUN]
    if args.pending:
        print(len(todo))
        return
    if not todo:
        print("nothing is due")
        return
    keep = None
    if args.trial:
        keep = pathlib.Path("trial")
        keep.mkdir(exist_ok=True)
    for old in ANSWERS.glob("*.json"):
        if time.time() - old.stat().st_mtime > 3 * 86400:
            old.unlink()
    ai, failed, finished = Model(), None, 0
    for title, ring, key in todo:
        try:
            run(title, ring, key, ai, keep)
            finished += 1
        except Unavailable as error:
            failed = f"The AI service failed: {error}"
            break
    print(ai.name, "tokens", dict(ai.tokens), f"about ${ai.cost:.2f}" if ai.cost else "(no price listed)")
    if failed:
        # Rounds already finished are still published; this fails only if there are none.
        print(failed)
        if not finished:
            raise SystemExit(1)


if __name__ == "__main__":
    main()
