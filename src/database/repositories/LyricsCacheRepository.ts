import {getEffectiveDocumentLanguage} from '@/core/utils/syllabifier';
import {sameRecording} from '@/features/lyrics/services/trackSessionMatcher';
import {buildTrackKey} from '@/core/utils/textNormalize';
import {LyricLine, LyricsDocument, SyncLevel} from '@/features/lyrics/models/lyrics';
import {getDatabase} from '../sqliteClient';
import {runInitialMigrations} from '../migrations/001_initial';

const CACHE_SYNC_RANK: Record<SyncLevel, number> = {
  phoneme: 6,
  syllable: 5,
  character: 4,
  word: 3,
  line: 2,
  plain: 1,
};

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

  /**
   * Replaces cached entries matching the same track + effective language so
   * a manual selection sticks cleanly on future replays even if artist strings differ.
   */
  replaceTrackLanguageCache(
    doc: LyricsDocument,
    trackContext?: {title?: string | null; artist?: string | null} | null,
  ): void {
    this.ensureInit();
    const db = getDatabase();
    const targetLang = getEffectiveDocumentLanguage(doc);
    const keys = new Set<string>([buildTrackKey(doc.artist, doc.title)]);
    if (trackContext?.title?.trim() && trackContext?.artist?.trim()) {
      keys.add(buildTrackKey(trackContext.artist, trackContext.title));
    }

    for (const trackKey of keys) {
      const existing = db.execute(
        `SELECT id, title, artist, album, duration_ms, language, plain_lyrics FROM lyrics_cache WHERE track_key = ?`,
        [trackKey],
      );
      const rows = existing.rows?._array ?? [];
      for (const row of rows) {
        const rowLang = getEffectiveDocumentLanguage({
          language: row.language ? String(row.language) : undefined,
          plainLyrics: row.plain_lyrics ? String(row.plain_lyrics) : undefined,
        });
        if (rowLang === targetLang && String(row.id) !== doc.id && sameRecording(doc, {
          title: String(row.title), artist: String(row.artist), album: String(row.album ?? ''),
          durationMs: Number(row.duration_ms),
        })) {
          db.execute(`DELETE FROM lyrics_cache WHERE id = ?`, [row.id]);
        }
      }
    }
    this.save(doc);
  }

  private mapRowToDocument(row: Record<string, unknown>): LyricsDocument {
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

  findBestByTrackPerLanguage(
    artist: string, title: string, album?: string, durationMs?: number,
  ): Record<string, LyricsDocument> {
    this.ensureInit();
    const db = getDatabase();
    const trackKey = buildTrackKey(artist, title);
    const res = db.execute(
      `SELECT * FROM lyrics_cache WHERE track_key = ? ORDER BY confidence DESC LIMIT 20`,
      [trackKey],
    );
    const rows = res.rows?._array ?? [];
    const byLang: Record<string, LyricsDocument> = {};
    const sorted = [...rows].sort((a, b) => {
      const sA = CACHE_SYNC_RANK[(a.sync_level as SyncLevel) ?? 'plain'] ?? 1;
      const sB = CACHE_SYNC_RANK[(b.sync_level as SyncLevel) ?? 'plain'] ?? 1;
      if (sA !== sB) return sB - sA;
      return Number(b.confidence) - Number(a.confidence);
    });
    for (const row of sorted) {
      const mapped = this.mapRowToDocument(row);
      if (!sameRecording(mapped, {artist, title, album, durationMs})) continue;
      const lang = getEffectiveDocumentLanguage(mapped);
      if (!byLang[lang]) {
        byLang[lang] = mapped;
      }
    }
    return byLang;
  }

  findBestByTrack(
    artist: string,
    title: string,
    preferredLanguage?: string,
  ): LyricsDocument | null {
    const byLang = this.findBestByTrackPerLanguage(artist, title);
    const entries = Object.values(byLang);
    if (entries.length === 0) return null;
    if (preferredLanguage) {
      const pref = preferredLanguage.trim().toLowerCase();
      if (byLang[pref]) return byLang[pref]!;
    }
    return (
      [...entries].sort(
        (a, b) =>
          (CACHE_SYNC_RANK[b.syncLevel] ?? 1) - (CACHE_SYNC_RANK[a.syncLevel] ?? 1) ||
          b.confidence - a.confidence,
      )[0] ?? null
    );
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
