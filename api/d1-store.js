// Storage on Cloudflare D1. Swap this file to store things somewhere else.
const MAX_BLOB = 1_800_000; // D1 rows are limited to 2 MB

async function pack(value) {
  const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}
async function unpack(bytes) {
  const stream = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).json();
}

export const d1Store = (db) => ({
  async listSites() {
    const { results } = await db.prepare("SELECT id, name, ring FROM sites ORDER BY created_at").all();
    return results.map((r) => ({ id: r.id, name: r.name, ring: JSON.parse(r.ring) }));
  },
  async addSite({ id, name, ring, createdAt }) {
    await db.prepare("INSERT OR IGNORE INTO sites (id, name, ring, created_at) VALUES (?, ?, ?, ?)").bind(id, name, JSON.stringify(ring), createdAt).run();
  },
  async removeSite(id) {
    await db.prepare("DELETE FROM sites WHERE id = ?").bind(id).run();
  },
  async latest(key, tier = null) {
    const row = await db.prepare("SELECT version, category, tier, fetched_at, model, EXISTS (SELECT 1 FROM baselines r WHERE r.site_key = baselines.site_key AND r.raw IS NOT NULL) AS has_raw FROM baselines WHERE site_key = ?1 AND (?2 IS NULL OR tier = ?2) ORDER BY tier DESC, version DESC LIMIT 1").bind(key, tier).first();
    return row && { version: row.version, category: row.category, tier: row.tier, fetchedAt: row.fetched_at, model: await unpack(row.model), hasRaw: Boolean(row.has_raw) };
  },
  async add({ key, tier, fetchedAt, ring, model, raw }) {
    const packed = await pack(raw);
    await db.prepare("INSERT INTO baselines (site_key, version, fetched_at, ring, model, raw, tier) SELECT ?1, COALESCE(MAX(version), 0) + 1, ?2, ?3, ?4, ?5, ?6 FROM baselines WHERE site_key = ?1")
      .bind(key, fetchedAt, JSON.stringify(ring), await pack(model), packed.byteLength > MAX_BLOB ? null : packed, tier).run();
  },
  async removeModels(key) {
    await db.prepare("DELETE FROM baselines WHERE site_key = ?").bind(key).run();
  },
  async removeRaw(key) {
    await db.prepare("UPDATE baselines SET raw = NULL WHERE site_key = ?").bind(key).run();
  },
  async countFetch(day) {
    const row = await db.prepare("INSERT INTO fetches (day, n) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET n = n + 1 RETURNING n").bind(day).first();
    return row.n;
  },
});
