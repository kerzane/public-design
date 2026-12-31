"""Sheets of street photos looking into George's Dock, newest first."""
import datetime, io, json, math, os, urllib.request
from PIL import Image, ImageDraw

def read(url, headers={}):
    request = urllib.request.Request(url, headers={"User-Agent": "public-design-platform/0.1", **headers})
    with urllib.request.urlopen(request, timeout=120) as r:
        return r.read()

lon0, lat0 = -6.24908, 53.34902
kx, ky = 111320 * math.cos(math.radians(lat0)), 110540
auth = {"Authorization": "OAuth " + os.environ["MAPILLARY_TOKEN"].strip()}
os.makedirs("survey", exist_ok=True)
found = {}
for x in (-40, 0, 40):
    for y in (-100, -50, 0, 50):
        b = f"{lon0 + (x - 22) / kx},{lat0 + (y - 27) / ky},{lon0 + (x + 22) / kx},{lat0 + (y + 27) / ky}"
        url = f"https://graph.mapillary.com/images?limit=2000&fields=id,captured_at,computed_geometry,computed_compass_angle,is_pano&bbox={b}"
        for p in json.loads(read(url, auth))["data"]:
            if "computed_geometry" in p:
                found[p["id"]] = p

def where(p):
    lon, lat = p["computed_geometry"]["coordinates"]
    return (lon - lon0) * kx, (lat - lat0) * ky

picked = []
for p in sorted(found.values(), key=lambda p: -p["captured_at"]):
    x, y = where(p)
    if not (-55 < x < 55 and -115 < y < 65):
        continue
    to = math.degrees(math.atan2(-x, max(-60, min(20, y)) - y)) % 360  # towards the dock's long axis
    if not p.get("is_pano") and abs((p["computed_compass_angle"] - to + 180) % 360 - 180) > 45:
        continue
    if all(math.dist((x, y), where(q)) > 18 for q in picked):
        picked.append(p)
    if len(picked) == 16:
        break
print("found", len(found), "picked", len(picked))

for n in range(0, len(picked), 4):
    sheet = Image.new("RGB", (1600, 1200), "black")
    for i, p in enumerate(picked[n:n + 4]):
        url = json.loads(read(f"https://graph.mapillary.com/{p['id']}?fields=thumb_2048_url", auth))["thumb_2048_url"]
        pic = Image.open(io.BytesIO(read(url))).convert("RGB")
        pic.thumbnail((800, 600))
        x, y = where(p)
        when = datetime.datetime.fromtimestamp(p["captured_at"] / 1000, datetime.timezone.utc)
        ImageDraw.Draw(pic).text((6, 6), f"at {x:.0f},{y:.0f} facing {p['computed_compass_angle']:.0f} {when:%Y-%m}", fill="yellow")
        sheet.paste(pic, ((i % 2) * 800, (i // 2) * 600))
    sheet.save(f"survey/dock{n // 4}.jpg", quality=85)
