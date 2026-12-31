"""Counts Mapillary street-level photos near each site."""
import collections, datetime, json, math, os, urllib.error, urllib.request

def get(url, headers={}):
    request = urllib.request.Request(url, headers={"User-Agent": "public-design-platform/0.1", **headers})
    with urllib.request.urlopen(request, timeout=90) as r:
        return json.load(r)

auth = {"Authorization": "OAuth " + os.environ["MAPILLARY_TOKEN"].strip()}
for site in get("https://public-design.kerzane.workers.dev/api/sites")["sites"]:
    ring = site["geometry"]["coordinates"][0][:-1]
    lon, lat = (sum(p[i] for p in ring) / len(ring) for i in (0, 1))
    for radius in (100, 200):
        dy = radius / 110540
        dx = dy / math.cos(math.radians(lat))
        try:
            found = get("https://graph.mapillary.com/images?limit=2000&fields=id,captured_at,is_pano"
                        f"&bbox={lon-dx},{lat-dy},{lon+dx},{lat+dy}", auth)["data"]
        except urllib.error.HTTPError as e:
            print("Error", site["properties"]["name"], radius, e.code, e.read()[:300])
            continue
        years = collections.Counter(datetime.datetime.fromtimestamp(f["captured_at"] / 1000, datetime.timezone.utc).year for f in found)
        print(site["properties"]["name"], f"within about {radius} m: {len(found)}, panoramas {sum(bool(f.get('is_pano')) for f in found)}", dict(sorted(years.items())))
