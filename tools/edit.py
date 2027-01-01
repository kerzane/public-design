"""Lets the vision model edit a model with basic shapes (one part of a round, see rounds.py).

It gets a plan of the model and, for a few street photos, the photo beside a drawing of the model
from the same spot. It answers with shapes to add, and things to change or remove. The answer is
data, checked here; nothing it writes is run.
"""
import collections, json, math, re

import numpy as np
from PIL import Image, ImageDraw

from read import CAMERA_HEIGHT, TEXT, NUMBER, find_walls, inside, obj, project

SHAPES = ["block", "slab", "rail", "pitched_roof", "steps", "cylinder"]
FORM = obj(
    add={"type": "array", "items": obj(label=TEXT, shape={"type": "string", "enum": SHAPES},
         points={"type": "array", "items": {"type": "array", "items": NUMBER}}, bottom=NUMBER, top=NUMBER, width=NUMBER, colour=TEXT)},
    change={"type": "array", "items": obj(id=TEXT, height=NUMBER, colour=TEXT, why=TEXT)},
    remove={"type": "array", "items": obj(id=TEXT, why=TEXT)})
# One call a round: one photo that sees buildings and one that looks across the site.
VIEWS, OPEN, PER_CALL, WIDE = 2, 1, 2, 1024


def colour(value, otherwise=(150, 150, 150)):
    if isinstance(value, str) and re.fullmatch(r"#?[0-9a-fA-F]{6}", value):
        value = "#" + value.lstrip("#")
        return tuple(int(value[i:i + 2], 16) for i in (1, 3, 5))
    return otherwise


def shade(c, by):
    return tuple(min(255, int(v * by)) for v in c)


# ---- Turning the model and the edits into flat faces ----

def upright(a, c, low, high, fill, trim=None):
    """A wall from a to c, in short pieces so that near and far sort properly. trim: (floor, glass)."""
    a, c = np.array(a, float), np.array(c, float)
    length = np.linalg.norm(c - a)
    if length < 0.05:
        return []
    normal = np.array([c[1] - a[1], a[0] - c[0]]) / length
    lit = shade(fill, 0.82 + 0.2 * abs(normal @ [0.6, 0.8]))
    out = []
    for i in range(int(length // 8) + 1):
        p, q = a + (c - a) * i / (int(length // 8) + 1), a + (c - a) * (i + 1) / (int(length // 8) + 1)
        quad = lambda lo, hi: np.array([[*p, lo], [*q, lo], [*q, hi], [*p, hi]])
        marks = []
        if trim:
            floor, glass = trim
            z = low + floor * 0.35
            while z + floor * 0.5 < high:
                marks.append((quad(z, z + floor * 0.5), glass))
                z += floor
        out.append((quad(low, high), lit, marks))
    return out


def prism(ring, low, high, fill, trim=None):
    faces = []
    for a, c in zip(ring, ring[1:] + ring[:1]):
        faces += upright(a, c, low, high, fill, trim)
    faces.append((np.array([[*p, high] for p in ring], float), shade(fill, 0.75), []))
    return faces


def strip(a, c, width):
    a, c = np.array(a, float), np.array(c, float)
    along = (c - a) / max(np.linalg.norm(c - a), 1e-9)
    side = np.array([-along[1], along[0]]) * width / 2
    return [list(a + side), list(c + side), list(c - side), list(a - side)]


def shape_faces(s):
    ring, low, high, fill = s["points"], s["bottom"], s["top"], colour(s["colour"])
    kind = s["shape"]
    if kind == "cylinder":
        x, y = ring[0]
        ring = [[x + s["width"] / 2 * math.cos(i * math.pi / 5), y + s["width"] / 2 * math.sin(i * math.pi / 5)] for i in range(10)]
        return prism(ring, low, high, fill)
    if kind == "rail":
        return [f for a, c in zip(ring, ring[1:]) for f in prism(strip(a, c, s["width"]), low, high, fill)]
    if kind == "steps":
        a, c = np.array(ring[0], float), np.array(ring[1], float)
        return [f for i in range(6) for f in prism(strip(a + (c - a) * i / 6, a + (c - a) * (i + 1) / 6, s["width"]), low, low + (high - low) * (i + 1) / 6, fill)]
    if kind == "slab":
        return prism(ring, low, high, fill)
    if kind == "pitched_roof":
        top = [*np.mean(ring, axis=0), high]
        return [(np.array([[*a, low], [*c, low], top]), shade(fill, 0.8 + 0.25 * (i % 2)), []) for i, (a, c) in enumerate(zip(ring, ring[1:] + ring[:1]))]
    return prism(ring, low, high, fill)


def scene(model, shapes):
    """(flat things on the ground, in drawing order; standing things)"""
    square = [[-400, -400], [400, -400], [400, 400], [-400, 400]]
    flat = [(square, (178, 174, 166))]
    flat += [(g, (139, 170, 100)) for g in model.get("greens", [])]
    flat += [(p, (196, 192, 182)) for p in model.get("paved", [])]
    dry = {b["i"] for b in model.get("basins", [])}
    flat += [(w, (150, 138, 118) if i in dry else (110, 150, 185)) for i, w in enumerate(model.get("water", []))]
    for road in model.get("roads", []):
        flat += [(strip(a, c, road.get("w", 4)), (170, 160, 150) if road.get("walk") else (105, 106, 110)) for a, c in zip(road["p"], road["p"][1:])]
    solid = []
    for b in model["buildings"]:
        face = b.get("face") or {}
        trim = (face.get("floor", 3.5), colour(face.get("glass"), (60, 80, 90))) if face else None
        solid += prism(b["p"], 0, b["h"], colour(face.get("wall"), colour(b.get("colour"), (170, 120, 95))), trim)
    for line in model.get("details", {}).get("rails", []):
        for a, c in zip(line, line[1:]):
            solid += upright(a[:2], c[:2], 0.9, 1.1, (70, 72, 76))
    for x, y in (p[:2] for p in model.get("lamps", [])):
        solid += upright([x - 0.1, y], [x + 0.1, y], 0, 5, (60, 60, 60))
    for x, y in (p[:2] for p in model.get("trees", [])):
        solid += upright([x - 0.2, y], [x + 0.2, y], 0, 2.5, (100, 75, 55))
        solid.append(("crown", (x, y), []))
    for s in shapes:
        solid += shape_faces(s)
    return flat, solid


# ---- Drawing from a photo's viewpoint ----

def clip(poly, planes):
    for normal, offset in planes:
        out = []
        for a, b in zip(poly, np.roll(poly, -1, 0)):
            da, db = a @ normal + offset, b @ normal + offset
            if da >= 0:
                out.append(a)
            if (da >= 0) != (db >= 0):
                out.append(a + (b - a) * da / (da - db))
        poly = np.array(out)
        if len(poly) < 3:
            return None
    return poly


def view(flat, solid, photo, width, height):
    f = (photo.get("camera_parameters") or [0.85])[0]
    tx, ty = 0.58 * width / max(width, height) / f, 0.58 * height / max(width, height) / f
    planes = [(np.array([0, 0, 1.0]), -0.5), (np.array([-1, 0, tx]), 0), (np.array([1, 0, tx]), 0), (np.array([0, -1, ty]), 0), (np.array([0, 1, ty]), 0)]
    eye = np.array([*photo["xy"], CAMERA_HEIGHT])
    picture = Image.new("RGB", (width, height), (205, 220, 232))
    draw = ImageDraw.Draw(picture)

    def paint(points, fill):
        seen = clip((points - eye) @ photo["R"].T, planes)
        if seen is not None:
            px, _ = project(photo, seen @ photo["R"] + eye, width, height)
            draw.polygon([tuple(p) for p in px], fill=fill)

    for ring, fill in flat:
        paint(np.array([[*p[:2], 0] for p in ring], float), fill)
    far = lambda face: math.dist(eye, [*face[1], 5] if isinstance(face[0], str) else face[0].mean(0))
    for face in sorted(solid, key=far, reverse=True):
        if isinstance(face[0], str):
            x, y = face[1]
            side = np.array([y - eye[1], eye[0] - x, 0]) / max(math.hypot(x - eye[0], y - eye[1]), 1e-9)
            ball = [np.array([x, y, 4.2]) + side * 2.2 * math.cos(t) + np.array([0, 0, 2.2 * math.sin(t)]) for t in np.linspace(0, 2 * math.pi, 12, False)]
            paint(np.array(ball), (80, 125, 60))
            continue
        paint(face[0], face[1])
        for points, fill in face[2]:
            paint(points, fill)
    return picture


def plan(model, shapes):
    size, reach = 1400, 160
    picture = Image.new("RGB", (size, size), (225, 222, 214))
    draw = ImageDraw.Draw(picture)
    at = lambda p: ((p[0] + reach) * size / (2 * reach), (reach - p[1]) * size / (2 * reach))
    flat, _ = scene(model, [])
    for ring, fill in flat[1:]:
        draw.polygon([at(p) for p in ring], fill=fill)
    for i, b in enumerate(model["buildings"]):
        draw.polygon([at(p) for p in b["p"]], fill=(190, 150, 130), outline=(60, 30, 20))
    for s in shapes:
        pts = [at(p) for p in s["points"]]
        draw.line(pts + ([] if s["shape"] in ("rail", "steps") else pts[:1]), fill=(200, 0, 200), width=3) if len(pts) > 1 else draw.ellipse([pts[0][0] - 4, pts[0][1] - 4, pts[0][0] + 4, pts[0][1] + 4], fill=(200, 0, 200))
    for i, b in enumerate(model["buildings"]):
        draw.text(at(np.mean(b["p"], axis=0)), f"b{i} {b['h']}m", fill=(0, 0, 0), anchor="mm", font_size=16)
    for v in range(-150, 151, 25):
        draw.line([at((v, -reach)), at((v, reach))], fill=(255, 255, 255), width=1)
        draw.line([at((-reach, v)), at((reach, v))], fill=(255, 255, 255), width=1)
        draw.text(at((v, -reach + 6)), f"e{v}", fill=(0, 0, 160), anchor="mm", font_size=18)
        draw.text(at((-reach + 8, v)), f"n{v}", fill=(0, 0, 160), anchor="mm", font_size=18)
    return picture


# ---- The round ----

def viewpoints(model, photos, used=()):
    """Photos that between them see the most buildings, from different places, new ones first."""
    walls = find_walls(model, photos)
    sees = collections.defaultdict(dict)
    for n, sides in walls.items():
        for wall in sides.values():
            for score, pid, _ in wall["views"][:8]:
                if photos.all[pid]["camera_type"] not in ("spherical", "equirectangular"):
                    sees[pid][n] = max(score, sees[pid].get(n, 0))
    picked, covered = [], collections.Counter()
    apart = lambda p: all(math.dist(photos.all[p]["xy"], photos.all[q]["xy"]) > 25 for q in picked)
    while len(picked) < VIEWS - OPEN:
        left = [p for p in sees if apart(p)]
        if not left:
            break
        best = max(left, key=lambda p: (p not in used, sum(s / (1 + 3 * covered[n]) for n, s in sees[p].items())))
        picked.append(best)
        covered.update(sees[best].keys())
    # The rest look across the site, whatever is there: docks, bridges, squares.
    across = [p for p, photo in photos.all.items() if photo["camera_type"] not in ("spherical", "equirectangular") and faces_centre(photo)]
    while len(picked) < VIEWS:
        left = [p for p in across if apart(p)]
        if not left:
            break
        picked.append(max(left, key=lambda p: (p not in used, photos.all[p]["captured_at"])))
    return picked


def faces_centre(photo):
    """Within 90 m of the middle of the site and pointing roughly at it."""
    x, y = photo["xy"]
    away = math.hypot(x, y)
    if not 10 < away < 90:
        return False
    ahead = photo["R"][2]  # the way the camera looks, in east, north, up
    return (-x * ahead[0] - y * ahead[1]) / (away * max(math.hypot(ahead[0], ahead[1]), 1e-9)) > 0.8


def middle(ring):
    return [round(sum(p[i] for p in ring) / len(ring), 1) for i in (0, 1)]


def blocks_building(shape, model):
    """Whether a solid thing from the ground would stand mostly inside a building already there."""
    if shape["shape"] not in ("block", "slab", "pitched_roof") or shape["bottom"] >= 2:
        return False
    xs, ys = [p[0] for p in shape["points"]], [p[1] for p in shape["points"]]
    spots = [(min(xs) + (max(xs) - min(xs)) * (i + 0.5) / 8, min(ys) + (max(ys) - min(ys)) * (j + 0.5) / 8) for i in range(8) for j in range(8)]
    spots = [p for p in spots if inside(p, shape["points"])]
    if not spots or (max(xs) - min(xs)) * (max(ys) - min(ys)) < 20:
        return False
    return sum(any(inside(p, b["p"]) and shape["bottom"] < b["h"] for b in model["buildings"]) for p in spots) > 0.3 * len(spots)


def checked(answer, model, edits, round_number):
    """Keeps what makes sense: on the site, of a believable size, not on top of a building."""
    for s in answer["add"][:80]:
        need = {"cylinder": 1, "rail": 2, "steps": 2}.get(s["shape"], 3)
        points = [[round(float(v), 2) for v in p] for p in s["points"] if len(p) == 2 and all(abs(v) <= 200 for v in p)]
        fill = colour(s["colour"], None)
        fine = len(points) == len(s["points"]) and need <= len(points) <= 40 and -5 <= s["bottom"] < s["top"] <= 80 and 0 <= s["width"] <= 30 and (need == 3 or s["width"] > 0)
        if fine and len(model.get("shapes", [])) + len(edits["add"]) < 800 and not blocks_building({**s, "points": points}, model):
            edits["add"].append({**s, "label": s["label"][:60], "points": points, "colour": "#%02x%02x%02x" % (fill or (150, 150, 150)), "id": f"s{round_number}-{len(edits['add'])}"})
        else:
            edits["refused"] += 1
    known = {f"b{i}": b for i, b in enumerate(model["buildings"])}
    for c in answer["change"][:20]:
        if c["id"] in known and (2 <= c["height"] <= 80 or c["height"] == 0):
            fill = colour(c["colour"], None)
            height = c["height"] if abs(c["height"] - known[c["id"]]["h"]) > 0.5 else 0
            if height or fill:
                edits["change"].append({"at": middle(known[c["id"]]["p"]), "height": height, "colour": "#%02x%02x%02x" % fill if fill else ""})
    added = {s["id"] for s in model.get("shapes", [])}
    for r in answer["remove"][:40]:
        if r["id"] in added:
            edits["remove"].append({"id": r["id"]})
        elif r["id"] in known and sum("at" in x for x in edits["remove"]) < 3:
            edits["remove"].append({"at": middle(known[r["id"]]["p"])})


PROMPT = """You are improving a 3D model of a real place so that it matches street photos. Coordinates are metres: e is east and n is north of the site centre, heights are above street level. The first image is a plan of the model with a 25 m grid; buildings are labelled with ids and heights.
Then for each photo you get two images: the real photo, and a drawing of the model from where we believe the photo was taken (that belief can be a few metres or degrees out). {about}
Compare each photo with its drawing and say what would make the model closer to reality. Add anything permanent that is missing, using these shapes: block (outline of 3 or more points, from bottom to top), slab (a thin flat thing such as a canopy or deck: outline, bottom, top), pitched_roof (outline; bottom is the eaves, top the ridge), rail (a line of 2 or more points with a width: railings, walls, beams, footbridges), steps (2 points, low end then high end, with a width), cylinder (1 point, width is the diameter: posts, columns, chimneys, masts). Compose complex things from several shapes, for example a bridge is a slab or rail deck plus posts and railings. Give each a short label and a #rrggbb colour. Use the plan and the drawing together to place things accurately. width is 0 where a shape does not need it.
Under change give buildings whose height or wall colour is clearly wrong (height 0 or colour "" to leave as it is). Under remove give the ids of buildings that are clearly not there, and of earlier additions (listed below, ids starting with s) that are wrong, misplaced or duplicated; add a corrected one if needed. Leave out people, vehicles and temporary things, and anything you cannot place. Already added, do not repeat: {done}"""


def editing(model, photos, ai, used, round_number, keep=None):
    """One pass over a few photos. Returns the changes and the photos used; `keep` is a folder for
    before-and-after pictures."""
    picked = viewpoints(model, photos, used)
    shots = {}
    for pid in picked:
        real = Image.fromarray(photos.image(pid))
        shots[pid] = real.resize((WIDE, round(real.height * WIDE / real.width)))
    flat, solid = scene(model, model.get("shapes", []))
    before = {pid: view(flat, solid, photos.all[pid], *shots[pid].size) for pid in picked}
    edits = {"add": [], "change": [], "remove": [], "refused": 0}
    top = plan(model, model.get("shapes", []))
    for start in range(0, len(picked), PER_CALL):
        group = picked[start:start + PER_CALL]
        about = " ".join(f"Photo {i + 1} (images {2 * i + 2} and {2 * i + 3}) was taken in {photos.all[p]['date']} from about e {round(photos.all[p]['xy'][0])}, n {round(photos.all[p]['xy'][1])}, facing compass bearing {round(photos.all[p].get('computed_compass_angle', 0))}." for i, p in enumerate(group))
        done = "; ".join(f"{s.get('id', 'new')} {s['label']} at {[round(v) for v in s['points'][0]]}" for s in model.get("shapes", []) + edits["add"]) or "nothing"
        answer = ai.ask(PROMPT.format(about=about, done=done), [top] + [im for p in group for im in (shots[p], before[p])], FORM)
        if answer:
            checked(answer, model, edits, round_number)
            edits["answered"] = True
    if keep:
        gone = {r.get("id") for r in edits["remove"]}
        flat, solid = scene(model, [s for s in model.get("shapes", []) + edits["add"] if s["id"] not in gone])
        for i, pid in enumerate(picked):
            w, h = shots[pid].size
            sheet = Image.new("RGB", (w, h * 3 + 20), (255, 255, 255))
            for row, image in enumerate((shots[pid], before[pid], view(flat, solid, photos.all[pid], w, h))):
                sheet.paste(image, (0, row * (h + 10)))
            sheet.save(keep / f"view_{i}.jpg", quality=80)
    return edits, picked
