import {getEffectiveDocumentLanguage} from '@/core/utils/syllabifier';
import {lyricsCacheRepository} from '@/database/repositories/LyricsCacheRepository';
import {CanonicalLyricsDocument} from '../canonical/canonicalSchema';
import {fromLyricsDocumentToCanonical} from '../canonical/lyricsJsonParser';
import {validateCanonicalDocument} from '../canonical/lyricsJsonValidator';
import {LyricsDocument} from '../models/lyrics';
import {lyricsExportService} from './lyricsExportService';
import {lyricsHistoryService} from './lyricsHistoryService';
import {
  withLibraryWrite,
  lyricsLocalStorageService,
  TrackMatchContext,
} from './lyricsLocalStorageService';
import {
  buildLyrqPhonemeDownloadDocument,
  buildSuggestedPhonemeJsonFilename,
  extractSourceRawFile,
  SourceRawFileDescriptor,
} from './lyricsPhonemeExportConverter';
import {getEffectiveSourceSyncLevel} from './trackSessionMatcher';

export interface DownloadLyricsResult {
  preserved?: {canonical: CanonicalLyricsDocument};
  canonical: CanonicalLyricsDocument;
  filePath: string;
  filename: string;
  sourceFilePath?: string | null;
}

export interface DownloadPhonemeJsonResult extends DownloadLyricsResult {
  safUri: string | null;
  warnings: string[];
}

export interface DownloadSourceFileResult {
  descriptor: SourceRawFileDescriptor;
  safUri: string | null;
}

export interface SaveLibraryBundleOptions {
  autoDownloaded?: boolean;
  existingFilePath?: string | null;
  userSelected?: boolean;
  replaceExistingMatches?: boolean;
  recordHistory?: boolean;
  trackContext?: TrackMatchContext | null;
}

async function saveCompanionSourceFile(
  category: 'Downloads' | 'Created' | 'Exports',
  lyricsDoc: LyricsDocument | null,
  canonical: CanonicalLyricsDocument,
  savedJsonFilename: string,
): Promise<string | null> {
  const rawDesc = extractSourceRawFile(lyricsDoc, canonical);
  if (!rawDesc || !rawDesc.content.trim()) return null;
  const stem = savedJsonFilename.replace(/\.json$/i, '');
  // Raw JSON must not replace the canonical JSON with the same stem.
  const extension = rawDesc.extension === 'json' ? 'source-json' : rawDesc.extension;
  const sourceFilename = `${stem}.${extension}`;
  try {
    const res = await lyricsLocalStorageService.saveSourceFile(
      category,
      canonical.metadata.artist,
      canonical.metadata.title,
      sourceFilename,
      rawDesc.content,
    );
    return res.filePath;
  } catch {
    return null;
  }
}

export const lyricsDownloadService = {
  /**
   * Saves both the enriched Lyrq JSON and its companion raw Source File into
   * the local app Library (Downloads folder), enforcing strictly one lyrics
   * file per song per language (replacing older variants across artist aliases).
   */
  async downloadProviderDocument(
    doc: LyricsDocument,
    options: SaveLibraryBundleOptions = {},
  ): Promise<DownloadLyricsResult> {
    const baseCanonical =
      doc.canonicalSource ?? fromLyricsDocumentToCanonical(doc, 'downloaded');
    const enriched = buildLyrqPhonemeDownloadDocument(doc, baseCanonical);
    const lang = getEffectiveDocumentLanguage(doc);
    const toSave: CanonicalLyricsDocument = {
      ...enriched,
      metadata: {
        ...enriched.metadata,
        language: lang,
        sourceType: 'downloaded',
        autoDownloaded: Boolean(options.autoDownloaded),
        ...(options.userSelected !== undefined ? {userSelected: options.userSelected} : {}),
      },
    };

    const result = await withLibraryWrite(async () => {
      const saved = await lyricsLocalStorageService.saveVariant(toSave, 'Downloads', {
        existingFilePath: options.existingFilePath,
        protectManual: options.autoDownloaded && !options.replaceExistingMatches,
      });
      if (saved.preserved) {
        return {
          ...saved, canonical: saved.preserved.canonical,
          sourceFilePath: saved.preserved.indexItem.sourceFilePath ?? null,
        };
      }
      const sourceFilePath = await saveCompanionSourceFile('Downloads', doc, toSave, saved.filename);
      return {...saved, canonical: toSave, sourceFilePath};
    });
    if (result.preserved) return result;
    if (!options.autoDownloaded || options.replaceExistingMatches) {
      try {
        lyricsCacheRepository.replaceTrackLanguageCache(doc, options.trackContext);
      } catch {
        // Ignore if cache DB is uninitialized
      }
    }

    if (options.recordHistory !== false) {
      lyricsHistoryService.recordDownload({
        title: doc.title,
        artist: doc.artist,
        album: doc.album,
        provider: doc.provider,
        syncLevel: getEffectiveSourceSyncLevel(doc),
        originalFormat: doc.originalFormat ?? 'LRC',
        filePath: result.filePath,
        filename: result.filename,
        isPhonemeJson: true,
      });
    }

    return result;
  },

  async downloadConvertedPhonemeJson(
    lyricsDoc: LyricsDocument | null,
    existingCanonical?: CanonicalLyricsDocument | null,
    options: {saveToLibrary?: boolean; recordHistory?: boolean} = {},
  ): Promise<DownloadPhonemeJsonResult> {
    const converted = buildLyrqPhonemeDownloadDocument(lyricsDoc, existingCanonical);
    const val = validateCanonicalDocument(converted);
    if (!val.valid) {
      throw new Error(`Validation failed: ${val.errors[0]}`);
    }
    const suggestedName = buildSuggestedPhonemeJsonFilename(converted);
    const shouldSaveToLibrary = options.saveToLibrary ?? true;

    let filePath = '';
    let filename = suggestedName;
    let sourceFilePath: string | null = null;

    if (shouldSaveToLibrary) {
      await withLibraryWrite(async () => {
        const saved = await lyricsLocalStorageService.saveVariant(converted, 'Downloads', {
          customFilename: suggestedName,
        });
        filePath = saved.filePath;
        filename = saved.filename;
        sourceFilePath = await saveCompanionSourceFile('Downloads', lyricsDoc, converted, saved.filename);
      });
    }

    const jsonString = JSON.stringify(converted, null, 2);
    const safUri = await lyricsExportService.exportRawContentToUserFolder(
      suggestedName,
      jsonString,
      'application/json',
    );

    if (shouldSaveToLibrary && options.recordHistory !== false) {
      lyricsHistoryService.recordDownload({
        title: converted.metadata.title,
        artist: converted.metadata.artist,
        album: converted.metadata.album,
        provider: converted.metadata.provider,
        syncLevel: lyricsDoc ? getEffectiveSourceSyncLevel(lyricsDoc) : 'phoneme',
        originalFormat: converted.metadata.originalFormat ?? 'Lyrq JSON',
        filePath,
        filename,
        isPhonemeJson: true,
      });
    }

    return {
      canonical: converted,
      filePath,
      filename,
      sourceFilePath,
      safUri,
      warnings: val.warnings,
    };
  },

  async downloadRawSourceFile(
    lyricsDoc?: LyricsDocument | null,
    existingCanonical?: CanonicalLyricsDocument | null,
  ): Promise<DownloadSourceFileResult> {
    const descriptor = extractSourceRawFile(lyricsDoc, existingCanonical);
    if (!descriptor || !descriptor.content.trim()) {
      throw new Error('No raw source lyrics content is available to download.');
    }
    const safUri = await lyricsExportService.exportRawContentToUserFolder(
      descriptor.suggestedFilename,
      descriptor.content,
      descriptor.mimeType,
    );
    return {descriptor, safUri};
  },
};
