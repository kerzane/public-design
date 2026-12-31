// Coarse ground heights for anywhere in Ireland, from the free "Terrain Tiles" set on AWS
// (built from EU-DEM and SRTM, about 25-30 m detail). Used where there is no laser scan.
const SOURCE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const ZOOM = 13;

// Reads an 8-bit RGB PNG (the only kind these tiles use) into { width, height, pixels }.
export async function readPng(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  let width = 0, height = 0;
  const data = [];
  for (let at = 8; at < bytes.length; ) {
    const length = view.getUint32(at), type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (type === "IHDR") {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      if (bytes[at + 16] !== 8 || bytes[at + 17] !== 2 || bytes[at + 20] !== 0) throw new Error("Unexpected kind of PNG");
    }
    if (type === "IDAT") data.push(bytes.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = new Uint8Array(await new Response(new Blob(data).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  const row = width * 3, pixels = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const at = y * row + x, left = x >= 3 ? pixels[at - 3] : 0, up = y ? pixels[at - row] : 0, corner = y && x >= 3 ? pixels[at - row - 3] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      pixels[at] = raw[y * (row + 1) + 1 + x] + guess;
    }
  }
  return { width, height, pixels };
}

// Position in tile pixels at ZOOM.
const pixel = (lon, lat) => {
  const n = 2 ** ZOOM * 256, r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
};

// Returns a function giving height in metres at a point, or NaN where there is no tile.
export async function fetchTerrain([south, west, north, east], source = SOURCE) {
  const [x0, y0] = pixel(west, north), [x1, y1] = pixel(east, south), tiles = new Map();
  for (let x = Math.floor((x0 - 1) / 256); x <= Math.floor((x1 + 1) / 256); x++)
    for (let y = Math.floor((y0 - 1) / 256); y <= Math.floor((y1 + 1) / 256); y++) {
      const response = await fetch(`${source}/${ZOOM}/${x}/${y}.png`, { signal: AbortSignal.timeout(20000) });
      if (response.status === 404) continue;
      if (!response.ok) throw new Error(`terrain tiles answered ${response.status}`);
      tiles.set(`${x}_${y}`, await readPng(new Uint8Array(await response.arrayBuffer())));
    }
  const sample = (i, j) => {
    const tile = tiles.get(`${Math.floor(i / 256)}_${Math.floor(j / 256)}`);
    if (!tile) return NaN;
    const at = ((j % 256) * 256 + (i % 256)) * 3, p = tile.pixels;
    return p[at] * 256 + p[at + 1] + p[at + 2] / 256 - 32768;
  };
  return (lon, lat) => {
    const [px, py] = pixel(lon, lat), u = px - 0.5, v = py - 0.5;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    return (sample(i, j) * (1 - a) + sample(i + 1, j) * a) * (1 - b) + (sample(i, j + 1) * (1 - a) + sample(i + 1, j + 1) * a) * b;
  };
}
