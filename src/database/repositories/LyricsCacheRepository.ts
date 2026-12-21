import {buildTrackKey} from '@/core/utils/textNormalize';
import {LyricLine, LyricsDocument, SyncLevel} from '@/features/lyrics/models/lyrics';
import {getDatabase} from '../sqliteClient';
import {runInitialMigrations} from '../migrations/001_initial';

export class LyricsCacheRepository {
  private initialized = false;

  private ensureInit(): void {
    if (this.initialized) return;
    runInitialMigrations(getDatabase());
    this.initialized = true;
  }

  save(doc: LyricsDocument): void {
    this.ensureInit();
    const db = getDatabase();
    const trackKey = buildTrackKey(doc.artist, doc.title);
    const now = Date.now();

    db.execute(
      `INSERT OR REPLACE INTO lyrics_cache (
        id, track_key, title, artist, album, duration_ms, provider, sync_level,
        language, confidence, plain_lyrics, raw_synced_lyrics, lines_json,
        is_instrumental, retrieved_at, last_accessed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        doc.id,
        trackKey,
        doc.title,
        doc.artist,
        doc.album ?? '',
        doc.durationMs,
        doc.provider,
        doc.syncLevel,
        doc.language,
        doc.confidence,
        doc.plainLyrics,
        doc.rawSyncedLyrics ?? null,
        JSON.stringify(doc.lines),
        doc.isInstrumental ? 1 : 0,
        doc.retrievedAt || now,
        now,
      ],
    );
  }

  findBestByTrack(artist: string, title: string): LyricsDocument | null {
    this.ensureInit();
    const db = getDatabase();
    const trackKey = buildTrackKey(artist, title);
    const res = db.execute(
      `SELECT * FROM lyrics_cache WHERE track_key = ? ORDER BY confidence DESC LIMIT 5`,
      [trackKey],
    );

    const rows = res.rows?._array ?? [];
    if (rows.length === 0) return null;

    // Prefer higher syncLevel if confidence is high
  const syncRank: Record<SyncLevel, number> = {
      phoneme: 6,
      syllable: 5,
      character: 4,
      word: 3,
      line: 2,
      plain: 1,
    };

    const sorted = [...rows].sort((a, b) => {
      const sA = syncRank[(a.sync_level as SyncLevel) ?? 'plain'] ?? 1;
      const sB = syncRank[(b.sync_level as SyncLevel) ?? 'plain'] ?? 1;
      if (sA !== sB) return sB - sA;
      return Number(b.confidence) - Number(a.confidence);
    });

    const row = sorted[0]!;
    let lines: LyricLine[] = [];
    try {
      lines = JSON.parse(String(row.lines_json ?? '[]')) as LyricLine[];
    } catch {
      lines = [];
    }

    const syncLevel = (row.sync_level as SyncLevel) ?? 'plain';
    const rawSynced = row.raw_synced_lyrics ? String(row.raw_synced_lyrics) : undefined;
    const providerStr = String(row.provider);
    const idStr = String(row.id);

    const inferredFormat = rawSynced
      ? rawSynced.includes('<tt')
        ? 'TTML'
        : /^\[\d+,\d+\]/m.test(rawSynced)
        ? 'YRC'
        : 'LRC'
      : syncLevel === 'plain'
      ? 'Plain Text'
      : 'LRC';
    const inferredTrackId = idStr.includes(':') ? idStr.split(':').slice(1).join(':') : idStr;
    const inferredUrl =
      providerStr === 'lrclib' && /^\d+$/.test(inferredTrackId)
        ? `https://lrclib.net/api/get/${inferredTrackId}`
        : providerStr === 'netease' && /^\d+$/.test(inferredTrackId)
        ? `https://music.163.com/song?id=${inferredTrackId}`
        : undefined;

    return {
      id: idStr,
      sourceTrackId: inferredTrackId,
      sourceUrl: inferredUrl,
      originalFormat: inferredFormat,
      originalSyncLevel: syncLevel,
      originalTimingSource: syncLevel === 'plain' ? 'none' : 'native',
      documentVersion: 1,
      title: String(row.title),
      artist: String(row.artist),
      album: row.album ? String(row.album) : undefined,
      durationMs: Number(row.duration_ms),
      provider: providerStr,
      syncLevel,
      timingSource: syncLevel === 'plain' ? 'none' : 'native',
      language: String(row.language ?? 'und'),
      confidence: Number(row.confidence),
      plainLyrics: String(row.plain_lyrics ?? ''),
      rawSyncedLyrics: rawSynced,
      lines,
      isInstrumental: Number(row.is_instrumental) === 1,
      retrievedAt: Number(row.retrieved_at),
      updatedAt: Number(row.retrieved_at),
    };
  }

  count(): number {
    this.ensureInit();
    const res = getDatabase().execute(`SELECT COUNT(*) AS cnt FROM lyrics_cache`);
    return Number(res.rows?._array?.[0]?.cnt ?? 0);
  }

  clearAll(): void {
    this.ensureInit();
    getDatabase().execute(`DELETE FROM lyrics_cache`);
  }
}

export const lyricsCacheRepository = new LyricsCacheRepository();
