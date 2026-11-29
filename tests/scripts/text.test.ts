/**
 * tests/scripts/text.test.ts
 *
 * Feed text cleaning for the data build (US-12), task 50 of
 * .kiro/specs/content-pages/tasks.md. The suite stays dormant until
 * scripts/build-data/text.ts exists.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { loadIfPresent } from '../helpers/when-present.ts';

// ---------------------------------------------------------------------------
// Local interface for the subject
// ---------------------------------------------------------------------------

interface TextExports {
  readonly cleanText: (s: string) => string;
  readonly truncateAtWord: (text: string, max: number) => string;
}

const subject = await loadIfPresent<TextExports>('/scripts/build-data/text.ts');

const MAX = 120;

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** Text wrapped in tags, CDATA and entities, mixed with arbitrary characters. */
const markupPiece = fc.oneof(
  fc.string({ unit: 'binary', maxLength: 20 }),
  fc.constantFrom(
    '<b>',
    '</b>',
    '<a href="x">',
    '<![CDATA[',
    ']]>',
    '&amp;',
    '&lt;',
    '&gt;',
    '&quot;',
    '&apos;',
    '&nbsp;',
    '&#65;',
    '&#x41;',
    '&amp;lt;',
    '&amp;amp;',
    '<',
    '>',
    ' ',
  ),
);
const markupText = fc.array(markupPiece, { maxLength: 12 }).map((parts) => parts.join(''));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.runIf(subject !== null)('build-data text helpers', () => {
  // Non-null here: the suite only runs when the module was found.
  const mod = (): TextExports => {
    if (subject === null) {
      throw new Error('build-data text module is missing');
    }
    return subject;
  };
  const clean = (s: string): string => mod().cleanText(s);
  const truncate = (s: string, max: number): string => mod().truncateAtWord(s, max);

  describe('cleanText', () => {
    it('unwraps CDATA', () => {
      expect(clean('<![CDATA[Hello world]]>')).toBe('Hello world');
    });

    it('strips tags', () => {
      expect(clean('<p>Hello <b>big</b> world</p>')).toBe('Hello big world');
    });

    it('decodes named entities', () => {
      expect(clean('Tom &amp; Jerry &quot;quoted&quot; it&apos;s&nbsp;fine')).toBe(
        'Tom & Jerry "quoted" it\'s fine',
      );
    });

    it('decodes decimal and hex numeric entities', () => {
      expect(clean('&#65;&#66; &#x43;&#x44;')).toBe('AB CD');
    });

    it('strips tags that appear only after CDATA is unwrapped', () => {
      expect(clean('<![CDATA[<b>Bold</b> news]]>')).toBe('Bold news');
    });

    it('strips tags that appear only after entities are decoded', () => {
      expect(clean('&lt;b&gt;Bold&lt;/b&gt; news')).toBe('Bold news');
    });

    it('removes leftover < and > characters', () => {
      const out = clean('a < b > c');
      expect(out).not.toContain('<');
      expect(out).not.toContain('>');
    });

    it('maps typographic characters to ASCII', () => {
      expect(clean('\u2018a\u2019 \u201Cb\u201D c\u2013d\u2014e\u2026')).toBe('\'a\' "b" c-d-e...');
    });

    it('drops other non-ASCII and control characters', () => {
      expect(clean('caf\u00E9 \u4E2D\u6587 \u0007bell')).toBe('caf bell');
    });

    it('collapses whitespace and trims', () => {
      expect(clean('  one \n\t two   three  ')).toBe('one two three');
    });

    it('does not change letter case', () => {
      expect(clean('Mixed CASE Text')).toBe('Mixed CASE Text');
    });

    it('returns an empty string for empty input', () => {
      expect(clean('')).toBe('');
    });
  });

  describe('truncateAtWord', () => {
    it('returns text of at most 120 characters unchanged', () => {
      const text = 'a'.repeat(60) + ' ' + 'b'.repeat(59);
      expect(text.length).toBe(MAX);
      expect(truncate(text, MAX)).toBe(text);
    });

    it('cuts at the last space at or before 120 characters', () => {
      const text = 'a'.repeat(100) + ' ' + 'b'.repeat(30);
      expect(truncate(text, MAX)).toBe('a'.repeat(100));
    });

    it('cuts at 120 when the first word is longer than 120', () => {
      const text = 'a'.repeat(200);
      expect(truncate(text, MAX)).toBe('a'.repeat(MAX));
    });

    it('cuts at 120 when the only space comes after the first 120 characters', () => {
      const text = 'a'.repeat(130) + ' tail';
      expect(truncate(text, MAX)).toBe('a'.repeat(MAX));
    });
  });

  describe('properties', () => {
    it('cleanText never contains < or >', () => {
      fc.assert(
        fc.property(fc.oneof(fc.string({ unit: 'binary' }), markupText), (s) => {
          const out = clean(s);
          expect(out).not.toContain('<');
          expect(out).not.toContain('>');
        }),
      );
    });

    it('cleanText is idempotent', () => {
      fc.assert(
        fc.property(fc.oneof(fc.string({ unit: 'binary' }), markupText), (s) => {
          const once = clean(s);
          expect(clean(once)).toBe(once);
        }),
      );
    });

    it('truncateAtWord(cleanText(s), 120) is at most 120 characters and a prefix of the cleaned text', () => {
      fc.assert(
        fc.property(fc.oneof(fc.string({ unit: 'binary' }), markupText), (s) => {
          const cleaned = clean(s);
          const out = truncate(cleaned, MAX);
          expect(out.length).toBeLessThanOrEqual(MAX);
          expect(cleaned.startsWith(out)).toBe(true);
        }),
      );
    });
  });
});
