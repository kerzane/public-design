"""Measures building heights from the 2015 Dublin laser scan and writes web/heights/.

One-off data preparation, run by hand; the website only reads the files it writes.
Needs numpy, rasterio and shapely.

Scan: DF Laefer, S Abuwarda, AV Vo, L Truong-Hong, H Gharibi (New York University), CC BY 4.0,
distributed by Geological Survey Ireland. Outlines: Tailte Eireann, CC BY 4.0.

The scan is a surface model only (roofs, trees and ground together), so the ground under each
building is estimated from the lowest points just around it.
"""
import io
import json
import math
import sys
import urllib.parse
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.warp import transform, transform_bounds
from rasterio.windows import Window, from_bounds
from shapely.geometry import shape

TILES = ["30795", "30796", "31019", "31020"]
DOWNLOAD = "https://gsi.geodata.gov.ie/downloads/lidar/NYU_{}.zip"
OUTLINES = "https://services-eu1.arcgis.com/FH5XCsx8rYXqnjF5/arcgis/rest/services/Buildings/FeatureServer/0/query"
CELL = 0.005  # degrees; must match api/heights.js
OUT = Path(__file__).resolve().parent.parent / "web" / "heights"


def measure(dsm, grid, polygon):
    """Returns (height in metres, roof pixels used), or None if it can't be measured."""
    reach = polygon.buffer(7)
    window = from_bounds(*reach.bounds, transform=grid).round_offsets().round_lengths()
    if (window.col_off < 0 or window.row_off < 0 or window.width < 1 or window.height < 1
            or window.col_off + window.width > dsm.shape[1] or window.row_off + window.height > dsm.shape[0]):
        return None
    patch = dsm[window.toslices()]
    local = rasterio.windows.transform(window, grid)
    valid = np.isfinite(patch) & (patch > -100) & (patch < 1000)

    def within(area):
        if area.is_empty:
            return patch[:0, 0]
        return patch[geometry_mask([area], patch.shape, local, invert=True) & valid]

    # Stay a metre inside the walls where the building is big enough, to avoid edge pixels.
    roof = within(polygon.buffer(-1))
    if roof.size < 6:
        roof = within(polygon)
    around = within(reach.difference(polygon.buffer(1.5)))
    if roof.size < 6 or around.size < 20:
        return None
    height = float(np.percentile(roof, 80) - np.percentile(around, 5))
    # Under 2 m usually means the building was not there in 2015.
    return (round(height, 1), int(roof.size)) if 2 <= height <= 100 else None


def read(url):
    request = urllib.request.Request(url, headers={"User-Agent": "public-design-platform/0.1"})
    with urllib.request.urlopen(request, timeout=300) as response:
        return response.read()


def outlines(bounds):
    """All building outlines in an Irish Transverse Mercator box, a page at a time."""
    offset = 0
    while True:
        params = dict(f="geojson", where="1=1", geometry=",".join(map(str, bounds)),
                      geometryType="esriGeometryEnvelope", inSR=2157, outSR=2157,
                      spatialRel="esriSpatialRelIntersects", outFields="GUID",
                      orderByFields="OBJECTID", resultOffset=offset, resultRecordCount=2000)
        body = json.loads(read(f"{OUTLINES}?{urllib.parse.urlencode(params)}"))
        if "error" in body:
            sys.exit(f"Outline server error: {body['error']}")
        yield from body["features"]
        offset += len(body["features"])
        if not body["features"] or not (body.get("exceededTransferLimit") or body.get("properties", {}).get("exceededTransferLimit")):
            return


def main():
    best = {}  # GUID -> (pixels, height, lon, lat)
    for tile in TILES:
        archive = zipfile.ZipFile(io.BytesIO(read(DOWNLOAD.format(tile))))
        name = next(n for n in archive.namelist() if n.lower().endswith(".tif"))
        with rasterio.MemoryFile(archive.read(name)) as memory, memory.open() as source:
            dsm, grid = source.read(1), source.transform
            features = list(outlines(source.bounds))
        for feature in features:
            polygon = shape(feature["geometry"])
            result = measure(dsm, grid, polygon)
            guid = feature["properties"]["GUID"]
            if result and result[1] > best.get(guid, (0,))[0]:
                at = polygon.centroid
                best[guid] = (result[1], result[0], at.x, at.y)
        print(f"tile {tile}: {len(features)} outlines, {len(best)} measured so far", flush=True)

    guids = list(best)
    lons, lats = transform("EPSG:2157", "EPSG:4326", [best[g][2] for g in guids], [best[g][3] for g in guids])
    cells = defaultdict(dict)
    for guid, lon, lat in zip(guids, lons, lats):
        cells[f"{math.floor(lon / CELL)}_{math.floor(lat / CELL)}"][guid] = best[guid][1]
    OUT.mkdir(parents=True, exist_ok=True)
    for cell, heights in cells.items():
        (OUT / f"{cell}.json").write_text(json.dumps(heights, separators=(",", ":"), sort_keys=True))
    values = np.array([best[g][1] for g in guids])
    print(f"{len(guids)} buildings in {len(cells)} files; median {np.median(values):.1f} m, "
          f"90th percentile {np.percentile(values, 90):.1f} m")


if __name__ == "__main__":
    main()
