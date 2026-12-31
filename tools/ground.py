"""Estimates ground height from the 2015 Dublin laser scan and writes web/ground/.

One-off data preparation, run by hand; the website only reads the files it writes.
Needs numpy, scipy, rasterio and shapely.

The scan is a surface model (roofs, trees and ground together), so the ground is estimated:
building outlines are blanked out, a low value is taken from each small block, gaps are filled
from their neighbours, and anything narrow that sticks up (tree crowns, vehicles) is shaved off.
"""
import io
import json
import math
import warnings
import zipfile

import numpy as np
import rasterio
from rasterio.features import geometry_mask
from rasterio.warp import transform
from scipy import ndimage
from shapely.geometry import shape

from heights import CELL, DOWNLOAD, OUT, TILES, outlines, read

BLOCK = 5            # pixels (metres) in each ground sample
ACROSS, UP = 64, 112  # samples per file, west-east and south-north: about 5 m apart
OUT = OUT.parent / "ground"


def terrain(dsm, built):
    """Ground for each BLOCK x BLOCK square of the surface model; NaN where it wasn't scanned."""
    valid = np.isfinite(dsm) & (dsm > -20) & (dsm < 1000)
    rows, cols = dsm.shape[0] // BLOCK, dsm.shape[1] // BLOCK

    def blocks(a):
        return a[:rows * BLOCK, :cols * BLOCK].reshape(rows, BLOCK, cols, BLOCK).swapaxes(1, 2).reshape(rows, cols, -1)

    open_ground = blocks(np.where(valid & ~built, dsm, np.nan))
    enough = np.isfinite(open_ground).sum(axis=2) >= 3
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # all-blank blocks
        low = np.where(enough, np.nanpercentile(open_ground, 10, axis=2), np.nan)
    scanned = blocks(valid).any(axis=2)
    nearest = ndimage.distance_transform_edt(np.isnan(low), return_distances=False, return_indices=True)
    filled = low[tuple(nearest)]
    filled = ndimage.grey_opening(filled, size=5, mode="nearest")
    filled = ndimage.median_filter(filled, size=3, mode="nearest")
    filled = ndimage.uniform_filter(filled, size=5, mode="nearest")
    return np.where(scanned, filled, np.nan)


def main():
    surface = grid = bounds = None
    for tile in TILES:
        archive = zipfile.ZipFile(io.BytesIO(read(DOWNLOAD.format(tile))))
        name = next(n for n in archive.namelist() if n.lower().endswith(".tif"))
        with rasterio.MemoryFile(archive.read(name)) as memory, memory.open() as source:
            dsm = source.read(1).astype("float32")
            dsm[(dsm <= -20) | (dsm >= 1000)] = np.nan
            if source.nodata is not None:
                dsm[dsm == source.nodata] = np.nan
            if surface is None:
                surface, grid, bounds = dsm, source.transform, source.bounds
            elif source.transform != grid or dsm.shape != surface.shape:
                raise SystemExit(f"tile {tile} is on a different grid: {source.bounds}")
            else:
                surface = np.fmax(surface, dsm)
        print(f"tile {tile}: {np.isfinite(dsm).mean():.0%} of the grid scanned", flush=True)

    polygons = [shape(f["geometry"]).buffer(1) for f in outlines(bounds)]
    built = geometry_mask(polygons, surface.shape, grid, invert=True)
    ground = terrain(surface, built)
    print(f"ground {np.nanmin(ground):.1f} to {np.nanmax(ground):.1f} m, median {np.nanmedian(ground):.1f} m")

    west, east = transform("EPSG:2157", "EPSG:4326", [bounds.left, bounds.right], [bounds.bottom, bounds.top])[0]
    south, north = transform("EPSG:2157", "EPSG:4326", [bounds.left, bounds.right], [bounds.bottom, bounds.top])[1]
    OUT.mkdir(parents=True, exist_ok=True)
    written = 0
    for cx in range(math.floor(west / CELL), math.floor(east / CELL) + 1):
        for cy in range(math.floor(south / CELL), math.floor(north / CELL) + 1):
            # Sample centres, row by row from the south-west corner.
            lons = [(cx + (i + 0.5) / ACROSS) * CELL for _ in range(UP) for i in range(ACROSS)]
            lats = [(cy + (j + 0.5) / UP) * CELL for j in range(UP) for _ in range(ACROSS)]
            xs, ys = transform("EPSG:4326", "EPSG:2157", lons, lats)
            cols, rows = ~grid * (np.array(xs), np.array(ys))
            at = np.array([rows / BLOCK - 0.5, cols / BLOCK - 0.5])
            values = ndimage.map_coordinates(ground, at, order=1, mode="constant", cval=np.nan)
            if np.isfinite(values).any():
                decimetres = [int(round(v * 10)) if np.isfinite(v) else None for v in values]
                (OUT / f"{cx}_{cy}.json").write_text(json.dumps(decimetres, separators=(",", ":")))
                written += 1
    print(f"{written} files")


if __name__ == "__main__":
    main()
