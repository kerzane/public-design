// Laser-measured building and ground heights, prepared by tools/ and served as static files.
const CELL = 0.005;

// tools/pack.mjs joins each cell's data into one file, because a Worker on the free plan may only make
// 50 requests while answering one of ours. `part` reads that file and picks out one kind of data.
const reading = new WeakMap();
async function part(read, name, kind) {
  if (!reading.has(read)) reading.set(read, new Map());
  const files = reading.get(read);
  if (!files.has(name)) files.set(name, read(`/cells/${name}.json`).then((response) => {
    if (response.status === 404) return {};
    if (!response.ok) throw new Error(`${kind} answered ${response.status}`);
    return response.json();
  }));
  return (await files.get(name))[kind];
}

// The files whose cells touch the box, with one cell spare for buildings on the edge.
export function cells([south, west, north, east]) {
  const names = [];
  for (let x = Math.floor(west / CELL) - 1; x <= Math.floor(east / CELL) + 1; x++)
    for (let y = Math.floor(south / CELL) - 1; y <= Math.floor(north / CELL) + 1; y++) names.push(`${x}_${y}`);
  return names;
}

// `read(path)` returns a Response. A missing file just means the scan doesn't cover that cell.
export async function fetchHeights(bbox, read) {
  return Object.assign({}, ...(await Promise.all(cells(bbox).map((name) => part(read, name, "heights")))));
}

const ACROSS = 64, UP = 112; // samples per ground file; must match tools/ground.py

// Returns a function giving the ground height in metres at a point, or NaN where there is no data.
export async function fetchGround(bbox, read) {
  const tiles = new Map(await Promise.all(cells(bbox).map(async (name) => [name, await part(read, name, "ground")])));
  const sample = (i, j) => {
    const x = Math.floor(i / ACROSS), y = Math.floor(j / UP);
    const value = tiles.get(`${x}_${y}`)?.[(j - y * UP) * ACROSS + (i - x * ACROSS)];
    return value == null ? NaN : value / 10;
  };
  return (lon, lat) => {
    const u = (lon / CELL) * ACROSS - 0.5, v = (lat / CELL) * UP - 0.5;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    return (sample(i, j) * (1 - a) + sample(i + 1, j) * a) * (1 - b) + (sample(i, j + 1) * (1 - a) + sample(i + 1, j + 1) * a) * b;
  };
}

// Roof shapes, keyed like the heights. Only buildings whose roofs aren't level have one.
export async function fetchRoofs(bbox, read) {
  return Object.assign({}, ...(await Promise.all(cells(bbox).map((name) => part(read, name, "roofs")))));
}
