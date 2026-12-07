-- Gil Vicente FC Feminino • Cloudflare D1 ACID Schema
-- Atomic row-level storage for Wellness, RPE, Hydration + JSON KV stores

CREATE TABLE IF NOT EXISTS entries (
  collection TEXT NOT NULL,
  entry_key TEXT NOT NULL,
  athlete_id TEXT,
  entry_date TEXT,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (collection, entry_key)
);

CREATE INDEX IF NOT EXISTS idx_entries_col_date ON entries(collection, entry_date);
CREATE INDEX IF NOT EXISTS idx_entries_col_ath ON entries(collection, athlete_id);

CREATE TABLE IF NOT EXISTS kv_store (
  store_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
