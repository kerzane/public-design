// Joins web/heights, web/ground and web/roofs into one file per cell, web/cells. Run before serving.
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";

const web = new URL("../web/", import.meta.url), cells = new Map();
for (const kind of ["heights", "ground", "roofs"]) {
  const dir = new URL(`${kind}/`, web);
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    if (!cells.has(file)) cells.set(file, {});
    cells.get(file)[kind] = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
  }
}
mkdirSync(new URL("cells/", web), { recursive: true });
for (const [file, data] of cells) writeFileSync(new URL(`cells/${file}`, web), JSON.stringify(data));
console.log(`${cells.size} cells packed`);
