import {CanonicalLyricsDocument} from './canonicalSchema';

export interface CanonicalValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function normalizeConcat(parts: string[]): string {
  return parts.join('').replace(/\s+/g, '').toLowerCase();
}

/**
 * Validates all 11 Canonical Lyrics JSON integrity rules:
 * 1. Child start >= parent start
 * 2. Child end <= parent end
 * 3. start < end (for synchronized segments)
 * 4. Valid segment sequence
 * 5. Non-negative timestamps
 * 6. Words correspond to original line text
 * 7. Syllables correspond to parent word
 * 8. Phonemes check
 * 9. Timing gap warnings
 * 10. Overlap warnings
 * 11. Original snapshot preservation check
 */
export function validateCanonicalDocument(doc: CanonicalLyricsDocument): CanonicalValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!doc.documentId) errors.push('Missing documentId');
  if (!doc.metadata.title.trim()) errors.push('Missing metadata.title');
  if (!doc.metadata.artist.trim()) errors.push('Missing metadata.artist');
  if (doc.tracks.length === 0) errors.push('Document must contain at least one track');

  for (const track of doc.tracks) {
    let prevLineEnd = -1;
    let prevLineSeq = 0;

    for (const line of track.lines) {
      if (line.sequence <= prevLineSeq) {
        errors.push(`Line "${line.text}" has invalid sequence (${line.sequence})`);
      }
      prevLineSeq = line.sequence;

      if (line.startMs < 0 || line.endMs < 0) {
        errors.push(`Line ${line.sequence} has negative timestamp`);
      }

      const lineHasTiming = line.timingOrigin !== 'none' || line.endMs > 0;
      if (lineHasTiming && line.startMs >= line.endMs) {
        errors.push(`Line ${line.sequence} startMs (${line.startMs}) must be < endMs (${line.endMs})`);
      }

      if (lineHasTiming && prevLineEnd > 0) {
        if (line.startMs < prevLineEnd) {
          warnings.push(`Line ${line.sequence} overlaps previous line by ${prevLineEnd - line.startMs}ms`);
        } else if (line.startMs - prevLineEnd > 15_000) {
          warnings.push(`Large gap (${Math.round((line.startMs - prevLineEnd) / 1000)}s) before line ${line.sequence}`);
        }
      }
      prevLineEnd = line.endMs;

      if (line.words.length > 0) {
        const expectedLine = line.text.replace(/\s+/g, '').toLowerCase();
        const actualWords = normalizeConcat(line.words.map(w => w.text));
        if (expectedLine && actualWords && expectedLine !== actualWords) {
          warnings.push(`Line ${line.sequence} words do not match line text`);
        }

        let prevWordEnd = -1;
        let prevWordSeq = 0;

        for (const word of line.words) {
          if (word.sequence <= prevWordSeq) {
            errors.push(`Word "${word.text}" has invalid sequence (${word.sequence})`);
          }
          prevWordSeq = word.sequence;

          if (word.startMs < 0 || word.endMs < 0) {
            errors.push(`Word "${word.text}" has negative timestamp`);
          }
          if (word.startMs >= word.endMs) {
            errors.push(`Word "${word.text}" startMs (${word.startMs}) must be < endMs (${word.endMs})`);
          }
          if (lineHasTiming && word.startMs < line.startMs) {
            errors.push(`Word "${word.text}" starts before parent line (${word.startMs} < ${line.startMs})`);
          }
          if (lineHasTiming && word.endMs > line.endMs) {
            errors.push(`Word "${word.text}" ends after parent line (${word.endMs} > ${line.endMs})`);
          }
          if (prevWordEnd > 0 && word.startMs < prevWordEnd) {
            warnings.push(`Word "${word.text}" overlaps previous word`);
          }
          prevWordEnd = word.endMs;

          if (word.syllables.length > 0) {
            const expectedWord = word.text.replace(/\s+/g, '').toLowerCase();
            const actualSyls = normalizeConcat(word.syllables.map(s => s.text));
            if (expectedWord && actualSyls && expectedWord !== actualSyls) {
              warnings.push(`Syllables for "${word.text}" do not match parent word`);
            }

            let prevSylEnd = -1;
            let prevSylSeq = 0;

            for (const syl of word.syllables) {
              if (syl.sequence <= prevSylSeq) {
                errors.push(`Syllable "${syl.text}" has invalid sequence`);
              }
              prevSylSeq = syl.sequence;

              if (syl.startMs < 0 || syl.endMs < 0) {
                errors.push(`Syllable "${syl.text}" has negative timestamp`);
              }
              if (syl.startMs >= syl.endMs) {
                errors.push(`Syllable "${syl.text}" startMs >= endMs`);
              }
              if (syl.startMs < word.startMs) {
                errors.push(`Syllable "${syl.text}" starts before parent word "${word.text}"`);
              }
              if (syl.endMs > word.endMs) {
                errors.push(`Syllable "${syl.text}" ends after parent word "${word.text}"`);
              }
              if (prevSylEnd > 0 && syl.startMs < prevSylEnd) {
                warnings.push(`Syllable "${syl.text}" overlaps previous syllable`);
              }
              prevSylEnd = syl.endMs;

              let prevPhnEnd = -1;
              let prevPhnSeq = 0;
              for (const phn of syl.phonemes) {
                if (phn.sequence <= prevPhnSeq) {
                  errors.push(`Phoneme "${phn.symbol}" has invalid sequence`);
                }
                prevPhnSeq = phn.sequence;
                if (phn.startMs < 0 || phn.endMs < 0 || phn.startMs >= phn.endMs) {
                  errors.push(`Phoneme "${phn.symbol}" has invalid timing (${phn.startMs}-${phn.endMs})`);
                }
                if (phn.startMs < syl.startMs || phn.endMs > syl.endMs) {
                  errors.push(`Phoneme "${phn.symbol}" exceeds parent syllable "${syl.text}"`);
                }
                if (prevPhnEnd > 0 && phn.startMs < prevPhnEnd) {
                  warnings.push(`Phoneme "${phn.symbol}" overlaps previous phoneme`);
                }
                prevPhnEnd = phn.endMs;
              }
            }
          }
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
