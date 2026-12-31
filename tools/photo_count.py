"""Counts openly licensed Wikimedia Commons photos near each site."""
import collections, json, time, urllib.parse, urllib.request

AGENT = {"User-Agent": "public-design-platform/0.1 (https://github.com/kerzane/public-design)"}
API = "https://commons.wikimedia.org/w/api.php?"

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60) as r:
        return json.load(r)

def commons(**params):
    time.sleep(1)
    return get(API + urllib.parse.urlencode(dict(params, action="query", format="json")))["query"]

for site in get("https://public-design.kerzane.workers.dev/api/sites")["sites"]:
    ring = site["geometry"]["coordinates"][0][:-1]
    lon, lat = (sum(p[i] for p in ring) / len(ring) for i in (0, 1))
    for radius in (100, 200):
        found = commons(list="geosearch", gscoord=f"{lat}|{lon}", gsradius=radius, gsnamespace=6, gslimit=500)["geosearch"]
        years, licences, kinds = collections.Counter(), collections.Counter(), collections.Counter()
        ids = [str(f["pageid"]) for f in found]
        for i in range(0, len(ids), 50):
            pages = commons(pageids="|".join(ids[i:i + 50]), prop="imageinfo", iiprop="extmetadata|mime")["pages"]
            for page in pages.values():
                info = page["imageinfo"][0]
                meta = info.get("extmetadata", {})
                kinds[info["mime"]] += 1
                licences[meta.get("LicenseShortName", {}).get("value", "?")] += 1
                taken = meta.get("DateTimeOriginal", {}).get("value", "")[:4]
                years["2016 or later" if taken >= "2016" and taken.isdigit() else "earlier or unknown"] += 1
        print(site["properties"]["name"], f"within {radius} m: {len(found)}", dict(years), dict(kinds), licences.most_common(4))
