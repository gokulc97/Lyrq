import {LyrqNative} from '@/native/android/LyrqNative';
import {CanonicalLyricsDocument} from '../canonical/canonicalSchema';
import {parseCanonicalLyricsJson} from '../canonical/lyricsJsonParser';
import {validateCanonicalDocument} from '../canonical/lyricsJsonValidator';
import {lyricsLocalStorageService} from './lyricsLocalStorageService';

export function buildSuggestedExportFilename(doc: CanonicalLyricsDocument): string {
  const safeArtist = doc.metadata.artist.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Artist';
  const safeTitle = doc.metadata.title.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Song';
  return `${safeArtist}_${safeTitle}_Lyrics.json`;
}

export const lyricsExportService = {
  async exportToUserFolder(
    doc: CanonicalLyricsDocument,
    customFilename?: string,
    options: {saveToLibrary?: boolean} = {},
  ): Promise<{uri: string | null; warnings: string[]}> {
    const val = validateCanonicalDocument(doc);
    if (!val.valid) {
      throw new Error(`Validation failed: ${val.errors[0]}`);
    }
    const filename = customFilename?.trim() || buildSuggestedExportFilename(doc);
    const finalName = filename.toLowerCase().endsWith('.json') ? filename : `${filename}.json`;
    const json = JSON.stringify(doc, null, 2);

    if (options.saveToLibrary) {
      await lyricsLocalStorageService.saveDocument(doc, 'Exports', finalName);
    }

    const uri = await LyrqNative.exportLyricsWithSaf(finalName, json);
    return {uri, warnings: val.warnings};
  },

  async exportRawContentToUserFolder(
    suggestedFilename: string,
    content: string,
    mimeType: string,
  ): Promise<string | null> {
    if (!content.trim()) {
      throw new Error('Source lyrics file is empty');
    }
    return LyrqNative.exportFileWithSaf(suggestedFilename, content, mimeType);
  },

  async importFromUserFolder(): Promise<{
    document: CanonicalLyricsDocument;
    filePath: string;
  } | null> {
    const raw = await LyrqNative.importLyricsWithSaf();
    if (!raw) return null;
    const doc = parseCanonicalLyricsJson(raw);
    const importedDoc: CanonicalLyricsDocument = {
      ...doc,
      metadata: {
        ...doc.metadata,
        sourceType: 'imported',
        autoDownloaded: false,
      },
    };
    const saved = await lyricsLocalStorageService.saveUniqueForTrackLanguage(
      importedDoc,
      'Downloads',
    );
    return {document: importedDoc, filePath: saved.filePath};
  },
};
