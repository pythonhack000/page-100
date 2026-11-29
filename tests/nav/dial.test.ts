/**
 * Tests for src/nav/dial.ts
 *
 * Covers US-02 of .kiro/specs/page-666/requirements.md and the
 * "Dial display" section of .kiro/specs/page-666/design.md.
 */

import { describe, it, expect } from 'vitest';
import { formatDial } from '../../src/nav/dial.ts';

describe('formatDial', () => {
  it('shows the current page for an empty buffer', () => {
    expect(formatDial('', 100)).toBe('P100');
  });

  it('shows one digit followed by two dashes', () => {
    expect(formatDial('6', 100)).toBe('P6--');
  });

  it('shows two digits followed by one dash', () => {
    expect(formatDial('66', 100)).toBe('P66-');
  });

  it('shows the full page number for three digits', () => {
    expect(formatDial('666', 100)).toBe('P666');
  });
});
