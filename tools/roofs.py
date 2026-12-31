"""Measures roof shapes from the 2015 Dublin laser scan and writes web/roofs/.

One-off data preparation, run by hand; the website only reads the files it writes.
Needs numpy, scipy, rasterio and shapely.

For each building outline it samples the height above ground on a 2 m grid. Buildings whose roof
is level all over are left out: their single height already describes them.
"""
import io
import json
import math
import zipfile
from collections import defaultdict

import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.warp import transform
from rasterio.windows import from_bounds
from scipy import ndimage
from shapely.geometry import shape

from heights import CELL, DOWNLOAD, OUT, TILES, measure, outlines, read

STEP = 2.0  # metres between samples
OUT = OUT.parent / "roofs"


def roof(dsm, grid, polygon, height, ground):
    """Returns heights above `ground` for the pixels of a building (NaN elsewhere) and their window,
    or None if the roof is level or too little of it was scanned."""
    window = from_bounds(*polygon.buffer(2).bounds, transform=grid).round_offsets().round_lengths()
    patch = dsm[window.toslices()].astype("float32")
    local = rasterio.windows.transform(window, grid)
    # Stay just inside the walls, where pixels mix roof and street.
    within = geometry_mask([polygon.buffer(-0.7)], patch.shape, local, invert=True)
    above = np.where(within, patch - ground, np.nan)
    above[(above < 1) | (above > height + 8)] = np.nan  # gaps, cranes and the like
    known = np.isfinite(above)
    if known.sum() < 12 or known.sum() < 0.5 * within.sum():
        return None
    nearest = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
    filled = ndimage.median_filter(above[tuple(nearest)], size=3, mode="nearest")
    if np.percentile(filled[within], 95) - np.percentile(filled[within], 5) < 1.2:
        return None
    return filled, local


def main():
    best = {}  # GUID -> (pixels, entry)
    for tile in TILES:
        archive = zipfile.ZipFile(io.BytesIO(read(DOWNLOAD.format(tile))))
        name = next(n for n in archive.namelist() if n.lower().endswith(".tif"))
        with rasterio.MemoryFile(archive.read(name)) as memory, memory.open() as source:
            dsm, grid = source.read(1), source.transform
            features = list(outlines(source.bounds))
        valid = np.isfinite(dsm) & (dsm > -20) & (dsm < 1000)
        dsm = np.where(valid, dsm, np.nan)
        for feature in features:
            polygon = shape(feature["geometry"])
            guid = feature["properties"]["GUID"]
            result = measure(dsm, grid, polygon)
            if not result or result[1] <= best.get(guid, (0,))[0]:
                continue
            height, pixels = result
            # The same ground level that the height was measured from.
            reach = polygon.buffer(7)
            window = from_bounds(*reach.bounds, transform=grid).round_offsets().round_lengths()
            patch = dsm[window.toslices()]
            ring = geometry_mask([reach.difference(polygon.buffer(1.5))], patch.shape,
                                 rasterio.windows.transform(window, grid), invert=True) & np.isfinite(patch)
            found = roof(dsm, grid, polygon, height, float(np.percentile(patch[ring], 5)))
            entry = None
            if found:
                filled, local = found
                west, south, east, north = polygon.bounds
                lons, lats = transform("EPSG:2157", "EPSG:4326", [west, east], [south, north])
                kx = 111320 * math.cos(math.radians(lats[0]))
                cols = math.ceil((lons[1] - lons[0]) * kx / STEP) + 1
                rows = math.ceil((lats[1] - lats[0]) * 110540 / STEP) + 1
                if cols * rows <= 2500:  # very large buildings keep a single height
                    xs = [lons[0] + i * STEP / kx for _ in range(rows) for i in range(cols)]
                    ys = [lats[0] + j * STEP / 110540 for j in range(rows) for _ in range(cols)]
                    e, n = transform("EPSG:4326", "EPSG:2157", xs, ys)
                    c, r = ~local * (np.array(e), np.array(n))
                    values = ndimage.map_coordinates(filled, [r - 0.5, c - 0.5], order=1, mode="nearest")
                    entry = {"o": [round(lons[0], 7), round(lats[0], 7)], "c": cols,
                             "z": [int(round(float(v) * 10)) for v in values]}
            at = polygon.centroid
            best[guid] = (pixels, entry, at.x, at.y)
        print(f"tile {tile}: {sum(1 for b in best.values() if b[1])} shaped roofs so far", flush=True)

    guids = [g for g in best if best[g][1]]
    lons, lats = transform("EPSG:2157", "EPSG:4326", [best[g][2] for g in guids], [best[g][3] for g in guids])
    cells = defaultdict(dict)
    for guid, lon, lat in zip(guids, lons, lats):
        cells[f"{math.floor(lon / CELL)}_{math.floor(lat / CELL)}"][guid] = best[guid][1]
    OUT.mkdir(parents=True, exist_ok=True)
    for cell, roofs in cells.items():
        (OUT / f"{cell}.json").write_text(json.dumps(roofs, separators=(",", ":"), sort_keys=True))
    print(f"{len(guids)} of {len(best)} measured buildings have a shaped roof, in {len(cells)} files")


if __name__ == "__main__":
    main()
