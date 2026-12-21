import {DownloadHistoryEntry, SearchHistoryEntry} from '@/core/types';
import {readJsonStorage, writeJsonStorage} from '@/services/storage/mmkvStorage';

const SEARCH_HISTORY_KEY = 'lyrq.searchHistory.v1';
const DOWNLOAD_HISTORY_KEY = 'lyrq.downloadHistory.v1';
const MAX_HISTORY_ENTRIES = 60;

export const lyricsHistoryService = {
  getSearchHistory(): SearchHistoryEntry[] {
    return readJsonStorage<SearchHistoryEntry[]>(SEARCH_HISTORY_KEY, []);
  },

  recordSearch(entry: Omit<SearchHistoryEntry, 'id' | 'searchedAt'>): SearchHistoryEntry[] {
    const existing = this.getSearchHistory();
    const normTitle = entry.title.trim().toLowerCase();
    const normArtist = entry.artist.trim().toLowerCase();
    const filtered = existing.filter(
      it =>
        !(
          it.title.trim().toLowerCase() === normTitle &&
          it.artist.trim().toLowerCase() === normArtist
        ),
    );
    const next: SearchHistoryEntry[] = [
      {
        ...entry,
        id: `sh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        searchedAt: Date.now(),
      },
      ...filtered,
    ].slice(0, MAX_HISTORY_ENTRIES);
    writeJsonStorage(SEARCH_HISTORY_KEY, next);
    return next;
  },

  removeSearchEntry(id: string): SearchHistoryEntry[] {
    const next = this.getSearchHistory().filter(it => it.id !== id);
    writeJsonStorage(SEARCH_HISTORY_KEY, next);
    return next;
  },

  clearSearchHistory(): void {
    writeJsonStorage(SEARCH_HISTORY_KEY, []);
  },

  getDownloadHistory(): DownloadHistoryEntry[] {
    return readJsonStorage<DownloadHistoryEntry[]>(DOWNLOAD_HISTORY_KEY, []);
  },

  recordDownload(entry: Omit<DownloadHistoryEntry, 'id' | 'downloadedAt'>): DownloadHistoryEntry[] {
    const existing = this.getDownloadHistory();
    const filtered = existing.filter(it => it.filePath !== entry.filePath);
    const next: DownloadHistoryEntry[] = [
      {
        ...entry,
        id: `dh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        downloadedAt: Date.now(),
      },
      ...filtered,
    ].slice(0, MAX_HISTORY_ENTRIES);
    writeJsonStorage(DOWNLOAD_HISTORY_KEY, next);
    return next;
  },

  removeDownloadEntry(filePath: string): DownloadHistoryEntry[] {
    const next = this.getDownloadHistory().filter(it => it.filePath !== filePath);
    writeJsonStorage(DOWNLOAD_HISTORY_KEY, next);
    return next;
  },

  clearDownloadHistory(): void {
    writeJsonStorage(DOWNLOAD_HISTORY_KEY, []);
  },
};
