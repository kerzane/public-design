// The open datasets used for tier 2. Both are CC BY 4.0 and answer queries for a small area.
const OUTLINES = "https://services-eu1.arcgis.com/FH5XCsx8rYXqnjF5/arcgis/rest/services/Buildings/FeatureServer/0/query";
// South Dublin only. Dublin City's published tree list has no coordinates.
const TREES = "https://services1.arcgis.com/PxbTDTskGHCe4sv6/arcgis/rest/services/Tree_Data_Survey_Oct_2022_SDCC/FeatureServer/0/query";

async function area(url, [south, west, north, east], outFields) {
  const params = new URLSearchParams({ f: "geojson", where: "1=1", geometry: [west, south, east, north].join(","),
    geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326", spatialRel: "esriSpatialRelIntersects", outFields });
  const response = await fetch(`${url}?${params}`, { signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  const body = await response.json();
  if (body.error || !Array.isArray(body.features)) throw new Error(body.error?.message ?? "Unexpected answer");
  if (body.exceededTransferLimit || body.properties?.exceededTransferLimit) throw new Error("Too many features for one request");
  return body;
}

// `override` points both at a stand-in server for local tests.
export async function fetchOfficial(bbox, override) {
  const [outlines, trees] = await Promise.all([area(override ?? OUTLINES, bbox, "GUID"), area(override ?? TREES, bbox, "Height,Spread,Species")]);
  return { outlines, trees };
}
