"""What OpenStreetMap has around George's Dock beyond the tier 1 query."""
import json, urllib.parse, urllib.request
box = "53.3478,-6.2510,53.3503,-6.2474"
q = f"""[out:json][timeout:60];(way["railway"]({box});way["barrier"]({box});node["barrier"]({box});way["man_made"]({box});
node["man_made"]({box});node["emergency"]({box});node["amenity"]({box});node["historic"]({box});way["historic"]({box});
node["tourism"="artwork"]({box});way["bridge"]({box});way["highway"="pedestrian"]({box});way["area:highway"]({box}););out geom;"""
request = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": q}).encode(),
                                 headers={"User-Agent": "public-design-platform/0.1"})
for e in json.load(urllib.request.urlopen(request, timeout=90))["elements"]:
    pts = e.get("geometry") or [e]
    print("OSM", json.dumps([e["type"][0], e.get("tags", {}), [[round(p["lon"], 6), round(p["lat"], 6)] for p in pts]], separators=(",", ":")))
