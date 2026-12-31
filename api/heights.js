// Laser-measured building heights, prepared by tools/heights.py and served as static files.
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
