"""Lists what Mapillary has detected around a site, and makes sheets of ground-level views."""
import collections, datetime, io, json, math, os, urllib.request
from PIL import Image, ImageDraw

def read(url, headers={}):
    request = urllib.request.Request(url, headers={"User-Agent": "public-design-platform/0.1", **headers})
    with urllib.request.urlopen(request, timeout=120) as r:
        return r.read()

sites = json.loads(read("https://public-design.kerzane.workers.dev/api/sites"))["sites"]
ring = next(s for s in sites if s["properties"]["name"] == "George's Dock")["geometry"]["coordinates"][0][:-1]
lon0, lat0 = (sum(p[i] for p in ring) / len(ring) for i in (0, 1))
kx, ky = 111320 * math.cos(math.radians(lat0)), 110540
auth = {"Authorization": "OAuth " + os.environ["MAPILLARY_TOKEN"].strip()}
os.makedirs("survey", exist_ok=True)

def box(r, x=0, y=0):
    return f"{lon0 + (x - r) / kx},{lat0 + (y - r) / ky},{lon0 + (x + r) / kx},{lat0 + (y + r) / ky}"

features = {}
for x in (-75, 75):
    for y in (-75, 75):
        url = f"https://graph.mapillary.com/map_features?limit=2000&fields=id,object_value,geometry,last_seen_at&bbox={box(75, x, y)}"
        for f in json.loads(read(url, auth))["data"]:
            features[f["id"]] = f
json.dump(list(features.values()), open("survey/features.json", "w"))
print("features", len(features))
for kind, n in collections.Counter(f["object_value"] for f in features.values()).most_common():
    print("kind", n, kind)

photos = []
for x in (-60, 0, 60):
    for y in (-60, 0, 60):
        url = f"https://graph.mapillary.com/images?limit=2000&fields=id,captured_at,computed_geometry,computed_compass_angle&bbox={box(30, x, y)}"
        found = [p for p in json.loads(read(url, auth))["data"] if "computed_geometry" in p]
        found.sort(key=lambda p: -p["captured_at"])
        picked = []
        for p in found:
            if all(abs((p["computed_compass_angle"] - q["computed_compass_angle"] + 180) % 360 - 180) > 70 for q in picked):
                picked.append(p)
            if len(picked) == 4:
                break
        print("cell", x, y, len(found))
        photos.append(((x, y), picked))

for (x, y), picked in photos:
    if not picked:
        continue
    sheet = Image.new("RGB", (1200, 900), "black")
    for i, p in enumerate(picked):
        url = json.loads(read(f"https://graph.mapillary.com/{p['id']}?fields=thumb_1024_url", auth))["thumb_1024_url"]
        pic = Image.open(io.BytesIO(read(url))).convert("RGB")
        pic.thumbnail((600, 450))
        lon, lat = p["computed_geometry"]["coordinates"]
        when = datetime.datetime.fromtimestamp(p["captured_at"] / 1000, datetime.timezone.utc)
        ImageDraw.Draw(pic).text((6, 6), f"at {(lon - lon0) * kx:.0f},{(lat - lat0) * ky:.0f} facing {p['computed_compass_angle']:.0f} {when:%Y-%m}", fill="yellow")
        sheet.paste(pic, ((i % 2) * 600, (i // 2) * 450))
    sheet.save(f"survey/{x}_{y}.jpg", quality=80)
