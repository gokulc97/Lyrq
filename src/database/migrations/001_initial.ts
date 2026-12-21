import {DatabaseAdapter} from '../sqliteClient';

export function runInitialMigrations(db: DatabaseAdapter): void {
  db.execute(`
    CREATE TABLE IF NOT EXISTS lyrics_cache (
      id TEXT PRIMARY KEY,
      track_key TEXT NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      duration_ms INTEGER NOT NULL,
      provider TEXT NOT NULL,
      sync_level TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'und',
      confidence REAL NOT NULL,
      plain_lyrics TEXT NOT NULL,
      raw_synced_lyrics TEXT,
      lines_json TEXT NOT NULL,
      is_instrumental INTEGER NOT NULL DEFAULT 0,
      retrieved_at INTEGER NOT NULL,
      last_accessed_at INTEGER NOT NULL
    )
  `);

  db.execute(`CREATE INDEX IF NOT EXISTS idx_lyrics_track_key ON lyrics_cache(track_key)`);
  db.execute(`CREATE INDEX IF NOT EXISTS idx_lyrics_retrieved ON lyrics_cache(retrieved_at)`);
}
