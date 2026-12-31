"""Counts Panoramax street-level photos near each site."""
import collections, json, math, urllib.request

def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "public-design-platform/0.1"})
    with urllib.request.urlopen(request, timeout=90) as r:
        return json.load(r)

for site in get("https://public-design.kerzane.workers.dev/api/sites")["sites"]:
    ring = site["geometry"]["coordinates"][0][:-1]
    lon, lat = (sum(p[i] for p in ring) / len(ring) for i in (0, 1))
    dy = 200 / 110540
    dx = dy / math.cos(math.radians(lat))
    found = get(f"https://api.panoramax.xyz/api/search?limit=1000&bbox={lon-dx},{lat-dy},{lon+dx},{lat+dy}")["features"]
    years = collections.Counter(f["properties"].get("datetime", "?")[:4] for f in found)
    print(site["properties"]["name"], f"within about 200 m: {len(found)}", dict(sorted(years.items())))
