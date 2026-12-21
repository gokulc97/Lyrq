import {open, QuickSQLiteConnection} from 'react-native-quick-sqlite';

export interface SQLiteRow {
  [key: string]: unknown;
}

export interface SQLiteResult {
  rows?: {
    _array: SQLiteRow[];
    length: number;
  };
  rowsAffected?: number;
}

export interface DatabaseAdapter {
  execute(sql: string, params?: unknown[]): SQLiteResult;
}

class InMemoryDatabaseFallback implements DatabaseAdapter {
  private tables = new Map<string, Map<string, SQLiteRow>>();

  execute(sql: string, params: unknown[] = []): SQLiteResult {
    const trimmed = sql.trim();
    const upper = trimmed.toUpperCase();

    if (upper.startsWith('CREATE TABLE') || upper.startsWith('CREATE INDEX')) {
      return {rows: {_array: [], length: 0}, rowsAffected: 0};
    }

    if (upper.startsWith('INSERT OR REPLACE INTO LYRICS_CACHE')) {
      const table = this.getTable('lyrics_cache');
      const id = String(params[0] ?? '');
      table.set(id, {
        id: params[0],
        track_key: params[1],
        title: params[2],
        artist: params[3],
        album: params[4],
        duration_ms: params[5],
        provider: params[6],
        sync_level: params[7],
        language: params[8],
        confidence: params[9],
        plain_lyrics: params[10],
        raw_synced_lyrics: params[11],
        lines_json: params[12],
        is_instrumental: params[13],
        retrieved_at: params[14],
        last_accessed_at: params[15],
      });
      return {rowsAffected: 1};
    }

    if (upper.startsWith('SELECT * FROM LYRICS_CACHE WHERE TRACK_KEY = ?')) {
      const table = this.getTable('lyrics_cache');
      const key = String(params[0] ?? '');
      const matched = Array.from(table.values())
        .filter(r => r.track_key === key)
        .sort((a, b) => Number(b.confidence) - Number(a.confidence));
      return {rows: {_array: matched, length: matched.length}};
    }

    if (upper.startsWith('DELETE FROM LYRICS_CACHE')) {
      const table = this.getTable('lyrics_cache');
      const count = table.size;
      table.clear();
      return {rowsAffected: count};
    }

    if (upper.startsWith('SELECT COUNT(*) AS CNT FROM LYRICS_CACHE')) {
      const table = this.getTable('lyrics_cache');
      return {rows: {_array: [{cnt: table.size}], length: 1}};
    }

    return {rows: {_array: [], length: 0}, rowsAffected: 0};
  }

  private getTable(name: string): Map<string, SQLiteRow> {
    let t = this.tables.get(name);
    if (!t) {
      t = new Map();
      this.tables.set(name, t);
    }
    return t;
  }
}

let dbInstance: DatabaseAdapter | null = null;

export function getDatabase(): DatabaseAdapter {
  if (dbInstance) return dbInstance;
  try {
    const conn: QuickSQLiteConnection = open({name: 'lyrq.db'});
    dbInstance = {
      execute: (sql: string, params?: unknown[]) => conn.execute(sql, params) as SQLiteResult,
    };
  } catch {
    dbInstance = new InMemoryDatabaseFallback();
  }
  return dbInstance;
}

export function setDatabaseForTesting(adapter: DatabaseAdapter): void {
  dbInstance = adapter;
}
