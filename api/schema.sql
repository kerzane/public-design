-- One row per fetch of map data for a site. Versions are never overwritten, so a design can
-- stay on the version it was started from.
CREATE TABLE IF NOT EXISTS baselines (site_key TEXT NOT NULL, version INTEGER NOT NULL, fetched_at TEXT NOT NULL, ring TEXT NOT NULL, model BLOB NOT NULL, raw BLOB, category TEXT NOT NULL DEFAULT 'status-quo', tier INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (site_key, version));
-- How many times a day the map data server has been asked.
CREATE TABLE IF NOT EXISTS fetches (day TEXT PRIMARY KEY, n INTEGER NOT NULL);
-- Sites people have added.
CREATE TABLE IF NOT EXISTS sites (id TEXT PRIMARY KEY, name TEXT NOT NULL, ring TEXT NOT NULL, created_at TEXT NOT NULL);
