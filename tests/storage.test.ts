import {describe, expect, it} from 'vitest';
import {decodeUtf8Base64, encodeUtf8Base64} from '../src/encoding.ts';
import {
  encodeSaveCode,
  isPlainObject,
  MAX_SAVE_CODE_LENGTH,
  mergeSaveCode,
  sanitizeStats,
  toCount,
} from '../src/storage.ts';
import type {Stats} from '../src/types.ts';

describe('storage and save-code validation', () => {
  it('validates plain objects and non-negative integer counts', () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject('str')).toBe(false);

    expect(toCount(5)).toBe(5);
    expect(toCount(4.9)).toBe(4);
    expect(toCount(-1)).toBe(0);
    expect(toCount(NaN)).toBe(0);
    expect(toCount(Infinity)).toBe(0);
    expect(toCount('5')).toBe(0);
  });

  it('strips unknown word IDs and coerces malformed fields in sanitizeStats', () => {
    const rawWords = {
      '1': {
        seen: -2,
        correct: 3.7,
        wrong: 'bad',
        streak: 2,
        bookmarked: true,
        known: true,
      },
      '9999': {seen: 10, bookmarked: true},
      __proto__: {polluted: true},
    };

    const sanitized = sanitizeStats(rawWords, Infinity, 4.4);

    expect(Object.keys(sanitized.words)).toEqual(['1']);
    expect(sanitized.words[1]).toEqual({
      seen: 0,
      correct: 3,
      wrong: 0,
      streak: 2,
      bookmarked: true,
      known: true,
    });
    expect(sanitized.highScore).toBe(0);
    expect(sanitized.bestStreak).toBe(4);
  });

  it('round-trips save codes containing UTF-8 cleanly via TextEncoder/TextDecoder', () => {
    const sample = 'café — ✓ ☆';
    expect(decodeUtf8Base64(encodeUtf8Base64(sample))).toBe(sample);

    const current: Stats = {words: {}, highScore: 150, bestStreak: 1};
    const incoming: Stats = {
      words: {
        1: {
          seen: 2,
          correct: 2,
          wrong: 0,
          streak: 2,
          bookmarked: true,
          known: false,
        },
        2: {
          seen: 1,
          correct: 0,
          wrong: 0,
          streak: 0,
          bookmarked: false,
          known: true,
        },
      },
      highScore: 300,
      bestStreak: 4,
    };
    const code = encodeSaveCode(incoming);

    const merged = mergeSaveCode(code, current);

    expect(merged.highScore).toBe(300);
    expect(merged.bestStreak).toBe(4);
    expect(merged.words[1].bookmarked).toBe(true);
    expect(merged.words[2].known).toBe(true);
  });

  it('rejects empty or oversized save codes and ignores array w payloads', () => {
    const base: Stats = {words: {}, highScore: 225, bestStreak: 2};

    expect(() => mergeSaveCode('', base)).toThrow('Invalid save code length');
    expect(() =>
      mergeSaveCode('A'.repeat(MAX_SAVE_CODE_LENGTH + 1), base),
    ).toThrow('Invalid save code length');

    const badPayload = encodeUtf8Base64(
      JSON.stringify({hs: 'Infinity', bs: 1, w: Array(251).fill(1)}),
    );
    const merged = mergeSaveCode(badPayload, base);
    expect(merged.highScore).toBe(225);
    expect(merged.words).toEqual({});
  });

  it('still reads save codes written by the legacy escape/unescape encoder', () => {
    // Captured from the previous exporter: btoa(unescape(encodeURIComponent(JSON.stringify(...)))).
    const legacyCode =
      'eyJ2Ijo0LCJocyI6MTIwLCJicyI6NywidyI6eyIxIjp7InNlZW4iOjMsImNvcnJlY3QiOjIsIndyb25nIjoxLCJzdHJl' +
      'YWsiOjIsImJvb2ttYXJrZWQiOnRydWV9LCIyNTAiOnsic2VlbiI6MSwiY29ycmVjdCI6MCwid3JvbmciOjEsInN0cmVh' +
      'ayI6MCwiYm9va21hcmtlZCI6ZmFsc2V9fX0=';
    const empty: Stats = {words: {}, highScore: 0, bestStreak: 0};

    const merged = mergeSaveCode(legacyCode, empty);

    expect(merged.highScore).toBe(120);
    expect(merged.bestStreak).toBe(7);
    expect(merged.words[1]).toEqual({
      seen: 3,
      correct: 2,
      wrong: 1,
      streak: 2,
      bookmarked: true,
      known: false,
    });
    expect(merged.words[250]).toEqual({
      seen: 1,
      correct: 0,
      wrong: 1,
      streak: 0,
      bookmarked: false,
      known: false,
    });
    // The legacy encoder produced this exact base64 for non-ASCII text too.
    expect(encodeUtf8Base64('caf\u00e9 \u2713 na\u00efve')).toBe(
      'Y2Fmw6kg4pyTIG5hw692ZQ==',
    );
  });
});
