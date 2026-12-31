// Laser-measured building and ground heights, prepared by tools/ and served as static files.
const CELL = 0.005;

// The files whose cells touch the box, with one cell spare for buildings on the edge.
export function cells([south, west, north, east]) {
  const names = [];
  for (let x = Math.floor(west / CELL) - 1; x <= Math.floor(east / CELL) + 1; x++)
    for (let y = Math.floor(south / CELL) - 1; y <= Math.floor(north / CELL) + 1; y++) names.push(`${x}_${y}`);
  return names;
}

// `read(path)` returns a Response. A missing file just means the scan doesn't cover that cell.
export async function fetchHeights(bbox, read) {
  const found = await Promise.all(cells(bbox).map(async (name) => {
    const response = await read(`/heights/${name}.json`);
    if (response.status === 404) return {};
    if (!response.ok) throw new Error(`heights answered ${response.status}`);
    return response.json();
  }));
  return Object.assign({}, ...found);
}

const ACROSS = 64, UP = 112; // samples per ground file; must match tools/ground.py

// Returns a function giving the ground height in metres at a point, or NaN where there is no data.
export async function fetchGround(bbox, read) {
  const tiles = new Map(await Promise.all(cells(bbox).map(async (name) => {
    const response = await read(`/ground/${name}.json`);
    if (response.status === 404) return [name, null];
    if (!response.ok) throw new Error(`ground answered ${response.status}`);
    return [name, await response.json()];
  })));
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
  const found = await Promise.all(cells(bbox).map(async (name) => {
    const response = await read(`/roofs/${name}.json`);
    if (response.status === 404) return {};
    if (!response.ok) throw new Error(`roofs answered ${response.status}`);
    return response.json();
  }));
  return Object.assign({}, ...found);
}
