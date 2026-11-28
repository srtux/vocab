import {decodeUtf8Base64, encodeUtf8Base64} from './encoding.ts';
import type {PersistedState, Stats, WordStat, WordTier} from './types.ts';
import {WORDS} from './words.ts';

export const STORAGE_KEY = 'vocab_sketchbook_250_v4';
const LEGACY_STORAGE_KEY = 'vocab_sketchbook_250_v3';
// A full 1,182-word save code fits well under 256 KiB; reject anything larger before decoding.
export const MAX_SAVE_CODE_LENGTH = 262144;

/** Returns true for non-null, non-array objects (what JSON.parse yields for `{...}`). */
export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Returns `value` as a non-negative safe integer; anything else becomes 0. */
export function toCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER)
    : 0;
}

/**
 * Builds a fresh, validated stats object from untrusted parsed JSON (`localStorage` or a
 * pasted save code). Only known word IDs and known fields are copied.
 */
export function sanitizeStats(
  rawWords: unknown,
  rawHighScore: unknown,
  rawBestStreak: unknown,
): Stats {
  const words: Record<number, WordStat> = {};
  if (isPlainObject(rawWords)) {
    for (const w of WORDS) {
      if (!Object.prototype.hasOwnProperty.call(rawWords, w.id)) continue;
      const entry = rawWords[String(w.id)];
      if (!isPlainObject(entry)) continue;
      words[w.id] = {
        seen: toCount(entry.seen),
        correct: toCount(entry.correct),
        wrong: toCount(entry.wrong),
        streak: toCount(entry.streak),
        bookmarked: entry.bookmarked === true,
        known: entry.known === true,
      };
    }
  }
  return {
    words,
    highScore: toCount(rawHighScore),
    bestStreak: toCount(rawBestStreak),
  };
}

/** Reads persisted stats and UI preferences from `storage` cleanly without throwing. */
export function loadPersistedState(
  storage: Storage | null | undefined,
  defaultDark = false,
): PersistedState {
  const out: PersistedState = {
    stats: {words: {}, highScore: 0, bestStreak: 0},
    dark: defaultDark,
  };
  if (!storage) return out;
  try {
    const raw =
      storage.getItem(STORAGE_KEY) ?? storage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return out;
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return out;
    out.stats = sanitizeStats(
      parsed.words,
      parsed.highScore,
      parsed.bestStreak,
    );
    if (typeof parsed.sound === 'boolean') out.soundEnabled = parsed.sound;
    if (typeof parsed.dark === 'boolean') out.dark = parsed.dark;
  } catch {
    // Ignore storage or malformed-JSON errors in sandboxed/private contexts.
  }
  return out;
}

/** Writes stats and UI preferences to `storage`, ignoring quota or sandbox failures. */
export function savePersistedState(
  storage: Storage | null | undefined,
  data: {
    stats: Stats;
    soundEnabled: boolean;
    dark: boolean;
  },
): void {
  if (!storage) return;
  try {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        words: data.stats.words,
        highScore: data.stats.highScore,
        bestStreak: data.stats.bestStreak,
        sound: data.soundEnabled,
        dark: data.dark,
      }),
    );
  } catch {
    // Ignore storage quota/access errors.
  }
}

/** Encodes stats into a shareable base64 save code. */
export function encodeSaveCode(stats: Stats): string {
  return encodeUtf8Base64(
    JSON.stringify({
      v: 4,
      hs: stats.highScore,
      bs: stats.bestStreak,
      w: stats.words,
    }),
  );
}

/** Decodes, validates, and merges an untrusted save code into `current`. */
export function mergeSaveCode(code: string, current: Stats): Stats {
  const trimmed = String(code).trim();
  if (!trimmed || trimmed.length > MAX_SAVE_CODE_LENGTH) {
    throw new Error('Invalid save code length');
  }
  const parsed: unknown = JSON.parse(decodeUtf8Base64(trimmed));
  if (!isPlainObject(parsed)) {
    throw new Error('Invalid save code');
  }
  const imported = sanitizeStats(parsed.w, parsed.hs, parsed.bs);
  return {
    highScore: Math.max(current.highScore, imported.highScore),
    bestStreak: Math.max(current.bestStreak, imported.bestStreak),
    words: isPlainObject(parsed.w) ? imported.words : current.words,
  };
}

/** Returns dynamic tier counts derived directly from `WORDS`, optionally scoped to a word group. */
export function getWordCounts(groupId = 'all'): {
  total: number;
  byTier: Record<WordTier, number>;
} {
  const byTier: Record<WordTier, number> = {1: 0, 2: 0, 3: 0};
  let total = 0;
  for (const w of WORDS) {
    if (groupId !== 'all' && w.group !== groupId) continue;
    byTier[w.tier] += 1;
    total += 1;
  }
  return {total, byTier};
}
