/**
 * tests/scripts/check-sizes.test.ts
 *
 * File size check for public/data (US-12), task 48 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * scripts/build-data/check-sizes.ts exists.
 */

import { describe, it, expect } from 'vitest';
import { loadIfPresent } from '../helpers/when-present.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface SizedFile {
  readonly name: string;
  readonly bytes: number;
}

interface CheckSizesExports {
  readonly findOversize: (files: readonly SizedFile[], limit: number) => SizedFile[];
}

const subject = await loadIfPresent<CheckSizesExports>('/scripts/build-data/check-sizes.ts');

const LIMIT = 2048;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('check-sizes findOversize', () => {
  // Non-null here: the suite only runs when the module was found.
  const find = (files: readonly SizedFile[], limit: number): SizedFile[] => {
    if (subject === null) {
      throw new Error('check-sizes module is missing');
    }
    return subject.findOversize(files, limit);
  };

  it('passes a file of 2047 bytes', () => {
    expect(find([{ name: 'news.json', bytes: 2047 }], LIMIT)).toEqual([]);
  });

  it('flags a file of 2048 bytes with its name and size', () => {
    expect(find([{ name: 'news.json', bytes: 2048 }], LIMIT)).toEqual([
      { name: 'news.json', bytes: 2048 },
    ]);
  });

  it('flags only the files at or over the limit', () => {
    const files: SizedFile[] = [
      { name: 'news.json', bytes: 2047 },
      { name: 'weather.json', bytes: 2048 },
      { name: 'rates.json', bytes: 331 },
      { name: 'weights.json', bytes: 5000 },
    ];
    expect(find(files, LIMIT)).toEqual([
      { name: 'weather.json', bytes: 2048 },
      { name: 'weights.json', bytes: 5000 },
    ]);
  });

  it('returns none for an empty list', () => {
    expect(find([], LIMIT)).toEqual([]);
  });
});
