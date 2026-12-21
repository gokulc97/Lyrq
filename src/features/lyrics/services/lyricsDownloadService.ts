import {CanonicalLyricsDocument} from '../canonical/canonicalSchema';
import {fromLyricsDocumentToCanonical} from '../canonical/lyricsJsonParser';
import {validateCanonicalDocument} from '../canonical/lyricsJsonValidator';
import {LyricsDocument} from '../models/lyrics';
import {lyricsExportService} from './lyricsExportService';
import {lyricsHistoryService} from './lyricsHistoryService';
import {lyricsLocalStorageService} from './lyricsLocalStorageService';
import {
  buildLyrqPhonemeDownloadDocument,
  buildSuggestedPhonemeJsonFilename,
  extractSourceRawFile,
  SourceRawFileDescriptor,
} from './lyricsPhonemeExportConverter';

export interface DownloadLyricsResult {
  canonical: CanonicalLyricsDocument;
  filePath: string;
  filename: string;
}

export interface DownloadPhonemeJsonResult extends DownloadLyricsResult {
  safUri: string | null;
  warnings: string[];
}

export interface DownloadSourceFileResult {
  descriptor: SourceRawFileDescriptor;
  safUri: string | null;
}

export const lyricsDownloadService = {
  async downloadProviderDocument(doc: LyricsDocument): Promise<DownloadLyricsResult> {
    const canonical = fromLyricsDocumentToCanonical(doc, 'downloaded');
    const saved = await lyricsLocalStorageService.saveDocument(canonical, 'Downloads');
    lyricsHistoryService.recordDownload({
      title: doc.title,
      artist: doc.artist,
      album: doc.album,
      provider: doc.provider,
      syncLevel: doc.syncLevel,
      originalFormat: doc.originalFormat ?? 'JSON',
      filePath: saved.filePath,
      filename: saved.filename,
      isPhonemeJson: false,
    });
    return {
      canonical,
      filePath: saved.filePath,
      filename: saved.filename,
    };
  },

  async downloadConvertedPhonemeJson(
    lyricsDoc: LyricsDocument | null,
    existingCanonical?: CanonicalLyricsDocument | null,
  ): Promise<DownloadPhonemeJsonResult> {
    const converted = buildLyrqPhonemeDownloadDocument(lyricsDoc, existingCanonical);
    const val = validateCanonicalDocument(converted);
    if (!val.valid) {
      throw new Error(`Validation failed: ${val.errors[0]}`);
    }
    const suggestedName = buildSuggestedPhonemeJsonFilename(converted);
    const saved = await lyricsLocalStorageService.saveDocument(
      converted,
      'Downloads',
      suggestedName,
    );
    const jsonString = JSON.stringify(converted, null, 2);
    const safUri = await lyricsExportService.exportRawContentToUserFolder(
      suggestedName,
      jsonString,
      'application/json',
    );
    lyricsHistoryService.recordDownload({
      title: converted.metadata.title,
      artist: converted.metadata.artist,
      album: converted.metadata.album,
      provider: converted.metadata.provider,
      syncLevel: 'phoneme',
      originalFormat: converted.metadata.originalFormat ?? 'Phoneme JSON',
      filePath: saved.filePath,
      filename: saved.filename,
      isPhonemeJson: true,
    });
    return {
      canonical: converted,
      filePath: saved.filePath,
      filename: saved.filename,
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
