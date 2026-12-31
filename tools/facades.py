"""Trial: cuts each building's walls out of Mapillary photos so they can be read.

For each wall it picks the photos that face it unobstructed, then writes a sheet per building:
the photo with the wall outlined, and the same wall flattened to a head-on view.
"""
import collections, datetime, io, json, math, os, sys, urllib.request
import numpy as np
from PIL import Image, ImageDraw

SITE, COUNT, CAMERA_HEIGHT, PER_M = "George's Dock", 10, 2.0, 14


def read(url, headers={}, data=None):
    request = urllib.request.Request(url, data=data, headers={"User-Agent": "public-design-platform/0.1", **headers})
    with urllib.request.urlopen(request, timeout=120) as r:
        return r.read()


def api(path, body=None):
    return json.loads(read("https://public-design.kerzane.workers.dev/api/" + path,
                           {"content-type": "application/json"}, json.dumps(body).encode() if body else None))


def crosses(a, b, c, d):
    side = lambda p, q, r: (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return side(a, b, c) * side(a, b, d) < 0 and side(c, d, a) * side(c, d, b) < 0


def rodrigues(r):
    r = np.array(r, float)
    angle = np.linalg.norm(r)
    if angle < 1e-9:
        return np.eye(3)
    x, y, z = r / angle
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + math.sin(angle) * k + (1 - math.cos(angle)) * k @ k


def project(photo, points, width, height):
    """Pixel positions of points (east, north, up from the ground) and whether each is in front."""
    p = (points - np.array([*photo["xy"], CAMERA_HEIGHT])) @ photo["R"].T
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    kind, params = photo["camera_type"], photo.get("camera_parameters") or []
    if kind in ("spherical", "equirectangular"):
        u = np.arctan2(x, z) / (2 * math.pi)
        v = np.arctan2(y, np.hypot(x, z)) / (2 * math.pi)
        front = np.ones(len(p), bool)
    else:
        f, k1, k2 = params
        if kind == "fisheye":
            length = np.maximum(np.hypot(x, y), 1e-9)
            theta = np.arctan2(length, z)
            s = f * theta * (1 + k1 * theta**2 + k2 * theta**4) / length
            u, v, front = s * x, s * y, theta < math.radians(80)
        else:
            front = z > 0.5
            a, b = x / np.maximum(z, 0.5), y / np.maximum(z, 0.5)
            r2 = a * a + b * b
            d = f * (1 + k1 * r2 + k2 * r2 * r2)
            u, v = d * a, d * b
            front &= r2 < 2.5  # the lens model folds back far off axis
    size = max(width, height)
    px = np.stack([u * size + width / 2, v * size + height / 2], 1)
    return px, front


def inside(px, front, width, height):
    return front & (px[:, 0] >= 0) & (px[:, 0] < width - 1) & (px[:, 1] >= 0) & (px[:, 1] < height - 1)


site = next(s for s in api("sites")["sites"] if s["properties"]["name"] == SITE)
ring = site["geometry"]["coordinates"][0][:-1]
model = api("baseline", {"ring": ring, "mode": "read"})["model"]
lon0, lat0 = (sum(p[i] for p in ring) / len(ring) for i in (0, 1))
kx, ky = 111320 * math.cos(math.radians(lat0)), 110540

auth = {"Authorization": "OAuth " + os.environ["MAPILLARY_TOKEN"].strip()}
fields = "id,captured_at,computed_geometry,computed_rotation,camera_type,camera_parameters,width,height,creator"
photos = {}
for i in range(4):
    for j in range(4):
        west, south = lon0 + (-200 + 100 * i) / kx, lat0 + (-200 + 100 * j) / ky
        url = f"https://graph.mapillary.com/images?limit=2000&fields={fields}&bbox={west},{south},{west + 100 / kx},{south + 100 / ky}"
        for p in json.loads(read(url, auth))["data"]:
            when = datetime.datetime.fromtimestamp(p["captured_at"] / 1000, datetime.timezone.utc)
            if when.year < 2018 or "computed_rotation" not in p or "computed_geometry" not in p or not p.get("width"):
                continue
            lon, lat = p["computed_geometry"]["coordinates"]
            p.update(xy=((lon - lon0) * kx, (lat - lat0) * ky), R=rodrigues(p["computed_rotation"]), date=when.strftime("%Y-%m"), year=when.year)
            photos[p["id"]] = p
print("photos usable:", len(photos), collections.Counter(p["year"] for p in photos.values()), collections.Counter(p["camera_type"] for p in photos.values()))

edges = [(n, b["p"][i], b["p"][(i + 1) % len(b["p"])]) for n, b in enumerate(model["buildings"]) if b["from"] != "guess" for i in range(len(b["p"]))]
walls = {}
for n, b in enumerate(model["buildings"]):
    if b["from"] == "guess" or b["h"] < 4:
        continue
    area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(b["p"], b["p"][1:] + b["p"][:1]))
    for k, (a, c) in enumerate(zip(b["p"], b["p"][1:] + b["p"][:1])):
        a, c = np.array(a, float), np.array(c, float)
        length = np.linalg.norm(c - a)
        if length < 8:
            continue
        along = (c - a) / length
        normal = np.array([along[1], -along[0]]) * (1 if area > 0 else -1)
        mid = (a + c) / 2
        grid = np.array([[*(a + (c - a) * s), z] for s in np.linspace(0.05, 0.95, 8) for z in np.linspace(0.5, b["h"], 6)])
        views = []
        for p in photos.values():
            to = np.array(p["xy"]) - mid
            dist = np.linalg.norm(to)
            if not 8 <= dist <= 90 or to @ normal / dist < 0.55:
                continue
            clear = 0
            for s in (0.2, 0.5, 0.8):
                target = a + (c - a) * s + normal * 0.3
                clear += not any(crosses(p["xy"], target, u, v) for _, u, v in edges)
            if clear < 2:
                continue
            thumb = (p["width"], p["height"])
            px, front = project(p, grid, *thumb)
            seen = inside(px, front, *thumb).mean()
            if seen < 0.55:
                continue
            f = (p.get("camera_parameters") or [0.16])[0]
            detail = min(f * min(max(thumb), 2048) / dist, 60) * (to @ normal / dist)
            views.append((seen * detail * {2025: 2.0, 2026: 2.0, 2024: 1.5, 2023: 1.3}.get(p["year"], 1), seen, dist, p["id"]))
        if views:
            walls[(n, k)] = dict(a=a, c=c, length=length, normal=normal, h=b["h"], views=sorted(views, reverse=True))

score = collections.Counter()
for (n, k), w in walls.items():
    score[n] += w["views"][0][0] * min(w["length"], 40)
chosen = [n for n, _ in score.most_common(COUNT)]
cache = {}


def image(pid):
    if pid not in cache:
        url = json.loads(read(f"https://graph.mapillary.com/{pid}?fields=thumb_2048_url", auth))["thumb_2048_url"]
        cache[pid] = np.array(Image.open(io.BytesIO(read(url))).convert("RGB"))
    return cache[pid]


os.makedirs("facades", exist_ok=True)
index = []
for n in chosen:
    b = model["buildings"][n]
    own = sorted(((k, w) for (m, k), w in walls.items() if m == n), key=lambda kw: -kw[1]["views"][0][0] * min(kw[1]["length"], 40))[:3]
    rows = []
    for k, w in own:
        picks, spots = [], []
        for view in w["views"]:
            xy = np.array(photos[view[3]]["xy"])
            if all(np.linalg.norm(xy - s) > 8 for s in spots):
                picks.append(view)
                spots.append(xy)
            if len(picks) == 2:
                break
        for _, seen, dist, pid in picks:
            p, pic = photos[pid], image(pid)
            height, width = pic.shape[:2]
            a, c, h = w["a"], w["c"], w["h"]
            # Outline on the photo, cropped with room around it in case the position is a little out.
            line = [[*(a + (c - a) * s), 0] for s in np.linspace(0, 1, 30)] + [[*(c + (a - c) * s), h] for s in np.linspace(0, 1, 30)]
            px, front = project(p, np.array(line, float), width, height)
            px = px[front]
            if len(px) < 3:
                continue
            marked = Image.fromarray(pic.copy())
            ImageDraw.Draw(marked).line([tuple(q) for q in np.vstack([px, px[:1]])], fill=(255, 0, 0), width=3)
            lo, hi = px.min(0), px.max(0)
            pad = (hi - lo) * 0.2 + 40
            box = [max(0, lo[0] - pad[0]), max(0, lo[1] - pad[1]), min(width, hi[0] + pad[0]), min(height, hi[1] + pad[1])]
            if box[2] - box[0] < 20 or box[3] - box[1] < 20:
                continue
            marked = marked.crop([int(v) for v in box])
            marked.thumbnail((720, 480))
            # The wall seen head on, left to right as you face it, ground at the bottom.
            left, right = (a, c) if (c - a) @ np.array([-w["normal"][1], w["normal"][0]]) > 0 else (c, a)
            cols, lines = int(w["length"] * PER_M), int((h + 2) * PER_M)
            s, z = np.meshgrid((np.arange(cols) + 0.5) / cols, h + 2 - (np.arange(lines) + 0.5) / PER_M)
            xy = left + (right - left) * s.reshape(-1, 1)
            px, front = project(p, np.column_stack([xy, z.reshape(-1)]), width, height)
            ok = inside(px, front, width, height)
            flat = np.full((cols * lines, 3), 128, np.uint8)
            q = px[ok].astype(int)
            flat[ok] = pic[q[:, 1], q[:, 0]]
            flat = Image.fromarray(flat.reshape(lines, cols, 3))
            flat.thumbnail((720, 480))
            label = f"building {n} {b.get('name') or ''} wall {k}: {w['length']:.0f} x {h} m, {p['date']}, {dist:.0f} m away, by {p.get('creator', {}).get('username', '?')}"
            row = Image.new("RGB", (1450, max(marked.height, flat.height) + 20), "white")
            ImageDraw.Draw(row).text((4, 4), label, fill="black")
            row.paste(marked, (0, 20))
            row.paste(flat, (730, 20))
            rows.append(row)
            index.append(dict(building=n, wall=k, photo=pid, date=p["date"], creator=p.get("creator", {}).get("username")))
    if rows:
        sheet = Image.new("RGB", (1450, sum(r.height + 8 for r in rows)), "black")
        y = 0
        for r in rows:
            sheet.paste(r, (0, y))
            y += r.height + 8
        sheet.save(f"facades/{n}.jpg", quality=82)
        print("sheet", n, b.get("name"), len(rows), "rows")
json.dump(index, open("facades/index.json", "w"))
