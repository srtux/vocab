/**
 * Persistent learner memory and adaptive UI preference store for the voice tutor.
 *
 * Stored in `localStorage` (separate from save codes and API keys) so Polly
 * remembers pacing, spelling preference, goals, personal notes, recurring mistakes,
 * and UI adaptations across reconnects and browser sessions.
 */

export type TutorVerbosity = 'ultra-brief' | 'concise' | 'detailed';
export type TutorPacing = 'fast' | 'normal' | 'relaxed';
export type UiCardScale = 'compact' | 'normal' | 'large';
export type UiAccentPreset = 'default' | 'calm' | 'high-contrast' | 'warm';

export interface TutorPreferences {
  verbosity: TutorVerbosity;
  spellNewWords: boolean;
  autoAdvance: boolean;
  pacing: TutorPacing;
  language: string;
}

export interface UiAdaptations {
  cardScale: UiCardScale;
  showSketch: boolean;
  showGroupBadge: boolean;
  focusMode: boolean;
  accentPreset: UiAccentPreset;
}

export interface MemoryNote {
  readonly id: string;
  readonly text: string;
  readonly tag?: string;
  readonly updatedAt: string;
}

export interface MistakeMemory {
  readonly word: string;
  readonly count: number;
  readonly lastMissedAt: string;
}

export interface TutorMemorySnapshot {
  preferences: TutorPreferences;
  uiAdaptations: UiAdaptations;
  goals: string[];
  notes: MemoryNote[];
  recentMistakes: MistakeMemory[];
}

export const TUTOR_MEMORY_STORAGE_KEY = 'vocab_sketchbook_tutor_memory_v1';

const MAX_GOALS = 10;
const MAX_NOTES = 30;
const MAX_MISTAKES = 25;

export function createDefaultTutorMemory(): TutorMemorySnapshot {
  return {
    preferences: {
      verbosity: 'ultra-brief',
      spellNewWords: true,
      autoAdvance: false,
      pacing: 'normal',
      language: 'en',
    },
    uiAdaptations: {
      cardScale: 'normal',
      showSketch: true,
      showGroupBadge: true,
      focusMode: false,
      accentPreset: 'default',
    },
    goals: [],
    notes: [],
    recentMistakes: [],
  };
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function sanitizeMemory(raw: unknown): TutorMemorySnapshot {
  const base = createDefaultTutorMemory();
  if (!isPlainRecord(raw)) return base;

  if (isPlainRecord(raw.preferences)) {
    const p = raw.preferences;
    if (
      p.verbosity === 'ultra-brief' ||
      p.verbosity === 'concise' ||
      p.verbosity === 'detailed'
    ) {
      base.preferences.verbosity = p.verbosity;
    }
    if (typeof p.spellNewWords === 'boolean')
      base.preferences.spellNewWords = p.spellNewWords;
    if (typeof p.autoAdvance === 'boolean')
      base.preferences.autoAdvance = p.autoAdvance;
    if (
      p.pacing === 'fast' ||
      p.pacing === 'normal' ||
      p.pacing === 'relaxed'
    ) {
      base.preferences.pacing = p.pacing;
    }
    if (typeof p.language === 'string' && p.language.trim().length > 0) {
      base.preferences.language = p.language.trim().slice(0, 24);
    }
  }

  if (isPlainRecord(raw.uiAdaptations)) {
    const u = raw.uiAdaptations;
    if (
      u.cardScale === 'compact' ||
      u.cardScale === 'normal' ||
      u.cardScale === 'large'
    ) {
      base.uiAdaptations.cardScale = u.cardScale;
    }
    if (typeof u.showSketch === 'boolean')
      base.uiAdaptations.showSketch = u.showSketch;
    if (typeof u.showGroupBadge === 'boolean')
      base.uiAdaptations.showGroupBadge = u.showGroupBadge;
    if (typeof u.focusMode === 'boolean')
      base.uiAdaptations.focusMode = u.focusMode;
    if (
      u.accentPreset === 'default' ||
      u.accentPreset === 'calm' ||
      u.accentPreset === 'high-contrast' ||
      u.accentPreset === 'warm'
    ) {
      base.uiAdaptations.accentPreset = u.accentPreset;
    }
  }

  if (Array.isArray(raw.goals)) {
    base.goals = raw.goals
      .filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
      .map((g) => g.trim().slice(0, 160))
      .slice(0, MAX_GOALS);
  }

  if (Array.isArray(raw.notes)) {
    base.notes = raw.notes
      .filter(isPlainRecord)
      .filter((n) => typeof n.text === 'string' && n.text.trim().length > 0)
      .map((n, idx) => ({
        id: typeof n.id === 'string' && n.id ? n.id : `note_${idx + 1}`,
        text: String(n.text).trim().slice(0, 240),
        tag:
          typeof n.tag === 'string' && n.tag.trim()
            ? n.tag.trim().slice(0, 32)
            : undefined,
        updatedAt:
          typeof n.updatedAt === 'string'
            ? n.updatedAt
            : new Date().toISOString(),
      }))
      .slice(0, MAX_NOTES);
  }

  if (Array.isArray(raw.recentMistakes)) {
    base.recentMistakes = raw.recentMistakes
      .filter(isPlainRecord)
      .filter((m) => typeof m.word === 'string' && m.word.trim().length > 0)
      .map((m) => ({
        word: String(m.word).trim().slice(0, 64),
        count:
          typeof m.count === 'number' &&
          Number.isFinite(m.count) &&
          m.count >= 1
            ? Math.floor(m.count)
            : 1,
        lastMissedAt:
          typeof m.lastMissedAt === 'string'
            ? m.lastMissedAt
            : new Date().toISOString(),
      }))
      .slice(0, MAX_MISTAKES);
  }

  return base;
}

/** Manages persistent learner memory, preferences, and UI adaptations. */
export class TutorMemoryStore {
  private readonly storage: Storage | null;
  private data: TutorMemorySnapshot;

  constructor(storage?: Storage | null) {
    this.storage =
      storage !== undefined
        ? storage
        : typeof localStorage !== 'undefined'
          ? localStorage
          : null;
    this.data = this.load();
  }

  private load(): TutorMemorySnapshot {
    if (!this.storage) return createDefaultTutorMemory();
    try {
      const raw = this.storage.getItem(TUTOR_MEMORY_STORAGE_KEY);
      if (!raw) return createDefaultTutorMemory();
      return sanitizeMemory(JSON.parse(raw));
    } catch {
      return createDefaultTutorMemory();
    }
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(TUTOR_MEMORY_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota or sandbox errors.
    }
  }

  getSnapshot(): TutorMemorySnapshot {
    return {
      preferences: {...this.data.preferences},
      uiAdaptations: {...this.data.uiAdaptations},
      goals: [...this.data.goals],
      notes: this.data.notes.map((n) => ({...n})),
      recentMistakes: this.data.recentMistakes.map((m) => ({...m})),
    };
  }

  updatePreferences(patch: Partial<TutorPreferences>): TutorMemorySnapshot {
    if (patch.verbosity) this.data.preferences.verbosity = patch.verbosity;
    if (typeof patch.spellNewWords === 'boolean') {
      this.data.preferences.spellNewWords = patch.spellNewWords;
    }
    if (typeof patch.autoAdvance === 'boolean') {
      this.data.preferences.autoAdvance = patch.autoAdvance;
    }
    if (patch.pacing) this.data.preferences.pacing = patch.pacing;
    if (typeof patch.language === 'string' && patch.language.trim()) {
      this.data.preferences.language = patch.language.trim().slice(0, 24);
    }
    this.persist();
    return this.getSnapshot();
  }

  updateUiAdaptations(
    patch: Partial<UiAdaptations> & {reset?: boolean},
  ): TutorMemorySnapshot {
    if (patch.reset) {
      this.data.uiAdaptations = createDefaultTutorMemory().uiAdaptations;
    } else {
      if (patch.cardScale) this.data.uiAdaptations.cardScale = patch.cardScale;
      if (typeof patch.showSketch === 'boolean') {
        this.data.uiAdaptations.showSketch = patch.showSketch;
      }
      if (typeof patch.showGroupBadge === 'boolean') {
        this.data.uiAdaptations.showGroupBadge = patch.showGroupBadge;
      }
      if (typeof patch.focusMode === 'boolean') {
        this.data.uiAdaptations.focusMode = patch.focusMode;
      }
      if (patch.accentPreset)
        this.data.uiAdaptations.accentPreset = patch.accentPreset;
    }
    this.persist();
    return this.getSnapshot();
  }

  addGoal(goal: string): TutorMemorySnapshot {
    const clean = goal.trim().slice(0, 160);
    if (!clean) return this.getSnapshot();
    const exists = this.data.goals.some(
      (g) => g.toLowerCase() === clean.toLowerCase(),
    );
    if (!exists) {
      this.data.goals = [clean, ...this.data.goals].slice(0, MAX_GOALS);
      this.persist();
    }
    return this.getSnapshot();
  }

  addNote(text: string, tag?: string): TutorMemorySnapshot {
    const clean = text.trim().slice(0, 240);
    if (!clean) return this.getSnapshot();
    const now = new Date().toISOString();
    const cleanTag = tag?.trim().slice(0, 32) || undefined;
    const filtered = this.data.notes.filter(
      (n) => n.text.toLowerCase() !== clean.toLowerCase(),
    );
    this.data.notes = [
      {id: `note_${Date.now()}`, text: clean, tag: cleanTag, updatedAt: now},
      ...filtered,
    ].slice(0, MAX_NOTES);
    this.persist();
    return this.getSnapshot();
  }

  recordMistake(word: string): void {
    const clean = word.trim();
    if (!clean) return;
    const now = new Date().toISOString();
    const existing = this.data.recentMistakes.find(
      (m) => m.word.toLowerCase() === clean.toLowerCase(),
    );
    const others = this.data.recentMistakes.filter(
      (m) => m.word.toLowerCase() !== clean.toLowerCase(),
    );
    this.data.recentMistakes = [
      {word: clean, count: (existing?.count ?? 0) + 1, lastMissedAt: now},
      ...others,
    ].slice(0, MAX_MISTAKES);
    this.persist();
  }

  forget(query?: string, clearAll = false): TutorMemorySnapshot {
    if (clearAll) {
      this.data = createDefaultTutorMemory();
      this.persist();
      return this.getSnapshot();
    }
    const q = (query ?? '').trim().toLowerCase();
    if (!q) return this.getSnapshot();
    this.data.goals = this.data.goals.filter(
      (g) => !g.toLowerCase().includes(q),
    );
    this.data.notes = this.data.notes.filter(
      (n) =>
        !n.text.toLowerCase().includes(q) &&
        !(n.tag ?? '').toLowerCase().includes(q),
    );
    this.data.recentMistakes = this.data.recentMistakes.filter(
      (m) => !m.word.toLowerCase().includes(q),
    );
    this.persist();
    return this.getSnapshot();
  }
}

/** Formats persisted learner memory as a compact prompt block for the live agent. */
export function formatMemoryForPrompt(snap: TutorMemorySnapshot): string {
  const lines: string[] = [
    `Preferences: verbosity=${snap.preferences.verbosity}, spell_new_words=${snap.preferences.spellNewWords}, auto_advance=${snap.preferences.autoAdvance}, pacing=${snap.preferences.pacing}, language=${snap.preferences.language}`,
    `UI state: card_scale=${snap.uiAdaptations.cardScale}, show_sketch=${snap.uiAdaptations.showSketch}, focus_mode=${snap.uiAdaptations.focusMode}, accent=${snap.uiAdaptations.accentPreset}`,
  ];
  if (snap.goals.length > 0) {
    lines.push(`Goals: ${snap.goals.join('; ')}`);
  }
  if (snap.notes.length > 0) {
    lines.push(
      `Remembered notes: ${snap.notes
        .slice(0, 8)
        .map((n) => (n.tag ? `[${n.tag}] ${n.text}` : n.text))
        .join(' | ')}`,
    );
  }
  if (snap.recentMistakes.length > 0) {
    lines.push(
      `Recent tricky words: ${snap.recentMistakes
        .slice(0, 8)
        .map((m) => `${m.word} (${m.count}x)`)
        .join(', ')}`,
    );
  }
  return lines.join('\n');
}
