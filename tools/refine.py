"""One round of correcting a tier 3 model against its photos.

For each building, the model's corners are drawn and numbered on photos where the model believes
they are, and the vision model says where those corners really are. From that, code solves where
each photo was really taken from and how high the building is. The vision model never guesses
metres. It also lists what it sees that the drawing lacks.

  python3 tools/refine.py --trial --site NAME    one round, publishing nothing; pictures in trial/
"""
import argparse, collections, json, math, pathlib

import numpy as np
from PIL import Image, ImageDraw

from read import BUILDINGS, CAMERA_HEIGHT, Model, Photos, TEXT, NUMBER, api, find_walls, obj, pending, project

# What is believed before looking: metres out, degrees out, and metres of error in a height.
POSITION, TURN, TILT, HEIGHT = 4.0, 6.0, 3.0, 4.0
PIXELS = 12.0  # how closely a corner can be pointed at, in thousandths of the picture

FORM = obj(
    points={"type": "array", "items": obj(marker={"type": "integer"}, seen={"type": "boolean"}, x=NUMBER, y=NUMBER)},
    missing={"type": "array", "items": obj(what=TEXT, where=TEXT)})


def turned(photo, yaw, pitch, dx, dy):
    """The photo with its position moved and its aim turned."""
    c, s = math.cos(yaw), math.sin(yaw)
    around_up = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    c, s = math.cos(pitch), math.sin(pitch)
    around_right = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    return {**photo, "R": around_right @ photo["R"] @ around_up, "xy": (photo["xy"][0] + dx, photo["xy"][1] + dy)}


def solve(views, height):
    """Least squares for each photo's correction and the building's height.

    views: list of (photo, size, [(corner x, corner y, is it on the roof, seen x, seen y)]),
    with seen positions in thousandths. Returns (corrections, height, typical miss).
    """
    def misses(p):
        out = []
        h = p[-1]
        for i, (photo, (width, height_px), points) in enumerate(views):
            dx, dy, yaw, pitch = p[4 * i: 4 * i + 4]
            moved = turned(photo, yaw, pitch, dx, dy)
            world = np.array([[x, y, h if roof else 0] for x, y, roof, _, _ in points], float)
            px, front = project(moved, world, width, height_px)
            got = px / [width, height_px] * 1000
            want = np.array([[u, v] for *_, u, v in points], float)
            r = np.where(front[:, None], (got - want) / PIXELS, 50.0)
            # A badly wrong point counts for less than its square.
            out.extend((np.sign(r) * np.sqrt(2 * (np.sqrt(1 + r * r) - 1))).ravel())
            out.extend([dx / POSITION, dy / POSITION, yaw / math.radians(TURN), pitch / math.radians(TILT)])
        out.append((h - height) / HEIGHT)
        return np.array(out)

    p = np.zeros(4 * len(views) + 1)
    p[-1] = height
    damping = 1e-2
    for _ in range(60):
        r = misses(p)
        jacobian = np.stack([(misses(p + step) - r) / 1e-4 for step in np.eye(len(p)) * 1e-4], 1)
        step = np.linalg.solve(jacobian.T @ jacobian + damping * np.eye(len(p)), -jacobian.T @ r)
        if np.sum(misses(p + step) ** 2) < np.sum(r ** 2):
            p, damping = p + step, damping / 3
        else:
            damping *= 5
        if damping > 1e6:
            break
    off = []
    for i, (photo, (width, height_px), points) in enumerate(views):
        dx, dy, yaw, pitch = p[4 * i: 4 * i + 4]
        world = np.array([[x, y, p[-1] if roof else 0] for x, y, roof, _, _ in points], float)
        px, _ = project(turned(photo, yaw, pitch, dx, dy), world, width, height_px)
        off.extend(np.linalg.norm(px / [width, height_px] * 1000 - np.array([[u, v] for *_, u, v in points]), axis=1))
    return p[:-1].reshape(-1, 4), float(p[-1]), float(np.median(off))


def choose(walls, photos):
    """Up to two photos of a building, from different places, preferring ones with the roof in frame."""
    scored = collections.defaultdict(float)
    for wall in walls.values():
        for score, pid, _ in wall["views"][:12]:
            photo = photos.all[pid]
            top = np.array([[*wall["a"], wall["h"]], [*wall["c"], wall["h"]]], float)
            px, front = project(photo, top, photo["width"], photo["height"])
            roof = sum(f and 0 <= u < photo["width"] and 0 <= v < photo["height"] for (u, v), f in zip(px, front))
            scored[pid] += score * (1 + roof)
    picked = []
    for pid in sorted(scored, key=scored.get, reverse=True):
        if all(math.dist(photos.all[pid]["xy"], photos.all[q]["xy"]) > 10 for q in picked):
            picked.append(pid)
        if len(picked) == 2:
            break
    return picked


def marked(photo, pic, walls, first):
    """The photo with the model's walls outlined and their corners numbered from `first`."""
    height, width = pic.shape[:2]
    picture = Image.fromarray(pic.copy())
    draw = ImageDraw.Draw(picture)
    markers, seen = {}, set()
    for wall in walls.values():
        a, c, h = wall["a"], wall["c"], wall["h"]
        line = [[*(a + (c - a) * s), 0] for s in np.linspace(0, 1, 30)] + [[*(c + (a - c) * s), h] for s in np.linspace(0, 1, 30)]
        px, front = project(photo, np.array(line, float), width, height)
        px = px[front]
        if len(px) > 2:
            draw.line([tuple(q) for q in np.vstack([px, px[:1]])], fill=(255, 0, 0), width=3)
        for x, y in (a, c):
            for roof in (False, True):
                key = (round(float(x), 1), round(float(y), 1), roof)
                if key in seen:
                    continue
                q, f = project(photo, np.array([[x, y, h if roof else 0]], float), width, height)
                if f[0] and 0 <= q[0][0] < width and 0 <= q[0][1] < height:
                    seen.add(key)
                    markers[first + len(markers)] = (float(x), float(y), roof, (float(q[0][0]), float(q[0][1])))
    for n, (*_, (u, v)) in markers.items():
        draw.ellipse([u - 9, v - 9, u + 9, v + 9], fill=(255, 255, 0), outline=(0, 0, 0))
        draw.text((u + 11, v - 16), str(n), fill=(255, 255, 0), stroke_width=3, stroke_fill=(0, 0, 0), font_size=26)
    return picture, markers


def building_round(n, model, walls, photos, ai):
    b = model["buildings"][n]
    views, pictures, about = [], [], []
    first = 1
    for pid in choose(walls[n], photos):
        photo, pic = photos.all[pid], photos.image(pid)
        picture, markers = marked(photo, pic, walls[n], first)
        if not markers:
            continue
        first += len(markers)
        height, width = pic.shape[:2]
        heading = photo.get("computed_compass_angle", 0)
        about.append(f"Photo {len(views) + 1} (images {len(pictures) + 1} clean and {len(pictures) + 2} marked): taken {photo['date']}, believed to be {round(photo['xy'][0])} m east and {round(photo['xy'][1])} m north of the site centre, facing {round(heading)} degrees. Markers {', '.join(f"{k} ({'roof' if m[2] else 'ground'})" for k, m in markers.items())}.")
        views.append((pid, photo, (width, height), markers))
        pictures.extend([Image.fromarray(pic), picture])
    if not views:
        return None
    prompt = ("Each street photo comes twice: clean, then marked with a rough 3D model of one building. Red outlines are the model's walls and numbered yellow dots its corners, at roof or ground level. The model is out of line with the real building, often by a lot, so a dot is usually NOT on the corner it stands for. "
              + " ".join(about) +
              " Use the marked image only to work out which real corner each number means. Then find that corner in the clean image, going by the edges of the building itself, and give its position there: x from 0 (left edge) to 1000 (right edge), y from 0 (top) to 1000 (bottom). Never copy the dot's position. Set seen to false if that corner is hidden, out of frame, or you are not sure which real corner it is; a few sure points are better than many guesses. Then under missing list up to five things near this building that are clearly in the photos but that a plain model of walls would not have, such as a footbridge, steps, a different roof shape or a separate wing.")
    answer = ai.ask(prompt, pictures, FORM)
    if not answer:
        return None
    found = {p["marker"]: p for p in answer["points"] if p["seen"] and 0 <= p["x"] <= 1000 and 0 <= p["y"] <= 1000}
    solved = []
    for pid, photo, size, markers in views:
        points = [(x, y, roof, found[k]["x"], found[k]["y"]) for k, (x, y, roof, _) in markers.items() if k in found]
        if len(points) >= 3:
            solved.append((pid, photo, size, points))
    for (pid, photo, size, markers), picture in zip(views, pictures[1::2]):
        draw = ImageDraw.Draw(picture)
        for k, (*_, at) in markers.items():
            if k in found:
                q = (found[k]["x"] * size[0] / 1000, found[k]["y"] * size[1] / 1000)
                draw.line([at, q], fill=(0, 255, 0), width=3)
                draw.ellipse([q[0] - 7, q[1] - 7, q[0] + 7, q[1] + 7], outline=(0, 255, 0), width=4)
        picture.save(f"trial/refine_{n}_{pid}.jpg", quality=80)
    result = {"building": n, "name": b.get("name"), "modelHeight": b["h"], "from": b["from"], "points": len(found), "missing": answer["missing"][:5]}
    if solved:
        moves, height, miss = solve([(p, s, pts) for _, p, s, pts in solved], b["h"])
        roofs = sum(any(pt[2] for pt in pts) for *_, pts in solved)
        result.update(height=round(height, 1), miss=round(miss, 1), roofPhotos=roofs,
                      moves=[{"photo": pid, "east": round(float(m[0]), 1), "north": round(float(m[1]), 1), "turn": round(math.degrees(m[2]), 1), "tilt": round(math.degrees(m[3]), 1), "points": len(pts)} for (pid, _, _, pts), m in zip(solved, moves)])
        # Trusted only when two photos see the roof and the corners then fit well.
        result["accept"] = bool(roofs >= 2 and miss < 25 and abs(height - b["h"]) > 1.5)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--trial", action="store_true", required=True)
    parser.add_argument("--site", required=True)
    args = parser.parse_args()
    ai = Model()
    pathlib.Path("trial").mkdir(exist_ok=True)
    for name, ring, key in list(pending(args.site))[:1]:
        model = api("baseline", {"ring": ring, "mode": "read", "tier": 3})["model"]
        photos = Photos(ring)
        walls = find_walls(model, photos)
        rank = sorted(walls, key=lambda n: -sum(w["views"][0][0] * min(w["length"], 40) for w in walls[n].values()))
        results = []
        for n in rank[:BUILDINGS]:
            found = building_round(n, model, walls, photos, ai)
            if found:
                print("refine", json.dumps(found))
                results.append(found)
        pathlib.Path("trial/refine.json").write_text(json.dumps(results, indent=1))
    print(ai.name, "tokens", dict(ai.tokens))


if __name__ == "__main__":
    main()
