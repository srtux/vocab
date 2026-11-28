import {WORD_SCENES} from './drawings/index.ts';
import {encodeSaveCode, mergeSaveCode} from './storage.ts';
import type {
  BankFilterOptions,
  BankStatusFilter,
  CustomDeckOptions,
  GameSnapshot,
  GameState,
  GradeSpokenResult,
  QuizMode,
  Stats,
  TierFilterId,
  WordEntry,
  WordSnapshot,
  WordStat,
} from './types.ts';
import {WORDS, WORD_GROUPS, WORD_GROUP_BY_ID} from './words.ts';

export type EngineSound = 'click' | 'reveal' | 'correct' | 'wrong' | 'fanfare';

export const DEFAULT_SET_SIZE = 10;
const RETRY_OFFSET = 3;
const MAX_SET_COPIES_PER_WORD = 3;

export type EngineEvent =
  | {kind: 'sound'; sound: EngineSound; streak?: number}
  | {kind: 'confetti'; count: number}
  | {kind: 'floatPoints'; text: string}
  | {kind: 'persist'};

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Pure quiz state machine, scoring, study-set selection, and bank filtering.
 * Contains zero DOM calls so it can be unit-tested directly in Node.
 */
export class QuizEngine {
  readonly state: GameState;
  private readonly setSize: number;
  private soundEnabled = true;
  private readonly onEvent?: (event: EngineEvent) => void;
  private readonly cardListeners = new Set<(snapshot: GameSnapshot) => void>();

  constructor(
    options: {
      initialStats?: Stats;
      dark?: boolean;
      soundEnabled?: boolean;
      setSize?: number;
      onEvent?: (event: EngineEvent) => void;
    } = {},
  ) {
    this.soundEnabled = options.soundEnabled ?? true;
    this.setSize = Math.max(1, options.setSize ?? DEFAULT_SET_SIZE);
    this.onEvent = options.onEvent;
    this.state = {
      mode: 'word2def',
      tier: 'all',
      group: 'all',
      deck: [],
      index: 0,
      stage: 'hidden',
      options: [],
      chosenIndex: -1,
      wasCorrect: false,
      lastPoints: 0,
      typedGuess: '',
      aiFeedback: '',
      hintText: '',
      seedOffset: 0,
      score: 0,
      streak: 0,
      hitNewBest: false,
      bankHide: true,
      dark: options.dark ?? false,
      stats: options.initialStats ?? {words: {}, highScore: 0, bestStreak: 0},
      setComplete: false,
      tierAllKnown: false,
      setGradedCount: 0,
      setCorrectCount: 0,
      setKnownCount: 0,
      setMissedIds: [],
      lastMissedRepeated: false,
      lastKnownUndo: null,
    };
  }

  get isSoundEnabled(): boolean {
    return this.soundEnabled;
  }

  private emit(event: EngineEvent): void {
    this.onEvent?.(event);
  }

  getStat(id: number): WordStat {
    return (
      this.state.stats.words[id] ?? {
        seen: 0,
        correct: 0,
        wrong: 0,
        streak: 0,
        bookmarked: false,
        known: false,
      }
    );
  }

  isMastered(id: number): boolean {
    const s = this.getStat(id);
    return s.known || s.streak >= 2;
  }

  needsReview(id: number): boolean {
    const s = this.getStat(id);
    return !s.known && (s.bookmarked || (s.wrong > 0 && s.streak < 2));
  }

  isCurrentRetry(): boolean {
    if (this.state.setComplete) return false;
    const w = this.state.deck[this.state.index];
    if (!w || !this.state.setMissedIds.includes(w.id)) return false;
    const firstIdx = this.state.deck.findIndex((item) => item.id === w.id);
    return firstIdx >= 0 && firstIdx < this.state.index;
  }

  /** Words still to learn in a level, within the given word group (default: the active one). */
  countRemainingInTier(
    tierId: TierFilterId,
    groupId: string = this.state.group,
  ): number {
    if (tierId === 'review') return this.countReview(groupId);
    let remaining = 0;
    for (const w of this.filterWords(tierId, groupId)) {
      if (!this.isMastered(w.id)) remaining += 1;
    }
    return remaining;
  }

  countMastered(): number {
    let mastered = 0;
    for (const w of WORDS) {
      if (this.isMastered(w.id)) mastered += 1;
    }
    return mastered;
  }

  resolveGroupId(groupInput?: string): string {
    const clean = (groupInput ?? '').trim().toLowerCase();
    if (!clean || clean === 'all' || clean === 'all groups') return 'all';
    if (WORD_GROUP_BY_ID.has(clean)) return clean;
    const byName = WORD_GROUPS.find((g) => g.name.toLowerCase() === clean);
    if (byName) return byName.id;
    const byPartial = WORD_GROUPS.find(
      (g) => g.id.includes(clean) || g.name.toLowerCase().includes(clean),
    );
    return byPartial ? byPartial.id : 'all';
  }

  resolveGroupName(groupId: string): string {
    if (groupId === 'all') return 'All groups';
    return WORD_GROUP_BY_ID.get(groupId)?.name ?? 'All groups';
  }

  countReview(groupId = 'all'): number {
    let review = 0;
    for (const w of WORDS) {
      if (groupId !== 'all' && w.group !== groupId) continue;
      if (this.needsReview(w.id)) review += 1;
    }
    return review;
  }

  filterWords(
    tierId: TierFilterId,
    groupId: string = this.state.group,
  ): WordEntry[] {
    const scoped =
      groupId === 'all'
        ? WORDS.slice()
        : WORDS.filter((w) => w.group === groupId);
    if (tierId === 'all') {
      return scoped;
    }
    if (tierId === 'review') {
      return scoped.filter((w) => this.needsReview(w.id));
    }
    const tierNum = Number(tierId);
    return scoped.filter((w) => w.tier === tierNum);
  }

  pickDistractors(target: WordEntry, count = 3): WordEntry[] {
    const sameGroupPos = shuffle(
      WORDS.filter(
        (w) =>
          w.id !== target.id &&
          w.group === target.group &&
          w.part_of_speech === target.part_of_speech,
      ),
    );
    const samePosTier = shuffle(
      WORDS.filter(
        (w) =>
          w.id !== target.id &&
          w.group !== target.group &&
          w.part_of_speech === target.part_of_speech &&
          w.tier === target.tier,
      ),
    );
    const samePosAny = shuffle(
      WORDS.filter(
        (w) =>
          w.id !== target.id &&
          w.group !== target.group &&
          w.part_of_speech === target.part_of_speech &&
          w.tier !== target.tier,
      ),
    );
    const rest = shuffle(
      WORDS.filter(
        (w) => w.id !== target.id && w.part_of_speech !== target.part_of_speech,
      ),
    );
    return [...sameGroupPos, ...samePosTier, ...samePosAny, ...rest].slice(
      0,
      count,
    );
  }

  toWordSnapshot(w: WordEntry | undefined): WordSnapshot | null {
    if (!w) return null;
    const s = this.getStat(w.id);
    const spec = WORD_SCENES[w.word];
    return {
      id: w.id,
      word: w.word,
      partOfSpeech: w.part_of_speech,
      definition: w.definition,
      example: w.example,
      tier: w.tier,
      tierName: w.tier_name,
      group: w.group,
      groupName: w.group_name,
      sketchCaption: spec ? spec[4] : '',
      bookmarked: s.bookmarked,
      known: s.known,
      mastered: this.isMastered(w.id),
      isRetry:
        this.isCurrentRetry() && this.state.deck[this.state.index]?.id === w.id,
      seen: s.seen,
      streak: s.streak,
    };
  }

  getSnapshot(): GameSnapshot {
    const activeWord = this.state.setComplete
      ? undefined
      : this.state.deck[this.state.index];
    const revealedChoices =
      !this.state.setComplete &&
      this.state.stage !== 'hidden' &&
      (this.state.mode === 'word2def' ||
        this.state.mode === 'blank' ||
        this.state.mode === 'ai')
        ? this.state.options.map((opt, idx) => ({
            number: idx + 1,
            text: this.state.mode === 'blank' ? opt.word : opt.definition,
          }))
        : [];
    return {
      mode: this.state.mode,
      tier: this.state.tier,
      group: this.state.group,
      groupName: this.resolveGroupName(this.state.group),
      stage: this.state.stage,
      cardPosition: activeWord ? this.state.index + 1 : 0,
      deckLength: this.state.deck.length,
      setComplete: this.state.setComplete,
      tierAllKnown: this.state.tierAllKnown,
      score: this.state.score,
      streak: this.state.streak,
      highScore: this.state.stats.highScore,
      bestStreak: this.state.stats.bestStreak,
      masteredCount: this.countMastered(),
      reviewCount: this.countReview(this.state.group),
      dark: this.state.dark,
      soundEnabled: this.soundEnabled,
      currentWord: this.toWordSnapshot(activeWord),
      revealedChoices,
    };
  }

  onCardChange(listener: (snapshot: GameSnapshot) => void): () => void {
    this.cardListeners.add(listener);
    return () => this.cardListeners.delete(listener);
  }

  notifyCardListeners(): void {
    const snap = this.getSnapshot();
    for (const listener of this.cardListeners) {
      try {
        listener(snap);
      } catch {
        // Isolate subscriber errors from core game transitions.
      }
    }
  }

  private resetCurrentCardStage(): void {
    const w = this.state.setComplete
      ? undefined
      : this.state.deck[this.state.index];
    this.state.stage = w ? 'choosing' : 'hidden';
    this.state.options =
      w && this.state.mode !== 'type'
        ? shuffle([w, ...this.pickDistractors(w, 3)])
        : [];
    this.state.chosenIndex = -1;
    this.state.wasCorrect = false;
    this.state.lastPoints = 0;
    this.state.typedGuess = '';
    this.state.aiFeedback = '';
    this.state.hintText = '';
    this.state.seedOffset = 0;
    this.state.lastMissedRepeated = false;
  }

  buildDeck(
    tierId: TierFilterId = this.state.tier,
    groupId: string = this.state.group,
    opts: {includeKnown?: boolean} = {},
  ): GameSnapshot {
    const resolvedGroup = this.resolveGroupId(groupId);
    this.state.tier = tierId;
    this.state.group = resolvedGroup;
    this.state.setComplete = false;
    this.state.tierAllKnown = false;
    this.state.setGradedCount = 0;
    this.state.setCorrectCount = 0;
    this.state.setKnownCount = 0;
    this.state.setMissedIds = [];
    this.state.lastKnownUndo = null;

    let pool = this.filterWords(tierId, resolvedGroup);
    if (!pool.length && tierId !== 'all') {
      this.state.tier = 'all';
      pool = this.filterWords('all', resolvedGroup);
    }
    if (!pool.length) {
      this.state.tier = 'all';
      this.state.group = 'all';
      pool = WORDS.slice();
    }

    const candidates =
      opts.includeKnown || this.state.tier === 'review'
        ? pool
        : pool.filter((w) => !this.isMastered(w.id) || this.needsReview(w.id));

    if (!candidates.length) {
      this.state.deck = [];
      this.state.index = 0;
      this.state.tierAllKnown = true;
      this.resetCurrentCardStage();
      this.notifyCardListeners();
      return this.getSnapshot();
    }

    // Exhaustive partition: every candidate lands in exactly one bucket.
    const review: WordEntry[] = [];
    const unseen: WordEntry[] = [];
    const rest: WordEntry[] = [];
    for (const w of candidates) {
      if (this.needsReview(w.id)) review.push(w);
      else if (this.getStat(w.id).seen === 0) unseen.push(w);
      else rest.push(w);
    }
    const ordered = [...shuffle(review), ...shuffle(unseen), ...shuffle(rest)];
    this.state.deck = ordered.slice(0, this.setSize);
    this.state.index = 0;
    this.resetCurrentCardStage();
    this.notifyCardListeners();
    return this.getSnapshot();
  }

  setGroup(groupId: string): GameSnapshot {
    return this.buildDeck(this.state.tier, groupId);
  }

  /**
   * Builds a custom practice deck dynamically from natural-language criteria
   * (e.g. "only hard words", "top SAT words", specific groups/POS/topics),
   * strictly skipping words the player already knows/mastered by default.
   */
  buildCustomDeck(opts: CustomDeckOptions): GameSnapshot {
    this.state.setComplete = false;
    this.state.tierAllKnown = false;
    this.state.setGradedCount = 0;
    this.state.setCorrectCount = 0;
    this.state.setKnownCount = 0;
    this.state.setMissedIds = [];
    this.state.lastKnownUndo = null;

    let pool: WordEntry[] = WORDS.slice();

    if (opts.words && opts.words.length > 0) {
      const wanted = new Set(opts.words.map((w) => w.trim().toLowerCase()));
      pool = pool.filter((w) => wanted.has(w.word.toLowerCase()));
    }

    if (opts.topSat) {
      pool = pool.filter((w) => w.id <= 250 || w.tier === 1);
    }

    if (opts.tiers && opts.tiers.length > 0) {
      const allowedTiers = new Set(opts.tiers);
      pool = pool.filter((w) => allowedTiers.has(w.tier));
      if (opts.tiers.length === 1) {
        this.state.tier = String(opts.tiers[0]) as TierFilterId;
      } else {
        this.state.tier = 'all';
      }
    } else if (opts.onlyReview) {
      this.state.tier = 'review';
    } else {
      this.state.tier = 'all';
    }

    if (opts.groups && opts.groups.length > 0) {
      const resolvedGroups = new Set(
        opts.groups
          .map((g) => this.resolveGroupId(g))
          .filter((id) => id !== 'all'),
      );
      if (resolvedGroups.size > 0) {
        pool = pool.filter((w) => resolvedGroups.has(w.group));
        this.state.group =
          resolvedGroups.size === 1 ? Array.from(resolvedGroups)[0] : 'all';
      } else {
        this.state.group = 'all';
      }
    } else {
      this.state.group = 'all';
    }

    if (opts.partOfSpeech?.trim()) {
      const pos = opts.partOfSpeech.trim().toLowerCase();
      pool = pool.filter((w) => w.part_of_speech.toLowerCase().includes(pos));
    }

    if (opts.topicQuery?.trim()) {
      const q = opts.topicQuery.trim().toLowerCase();
      pool = pool.filter(
        (w) =>
          w.word.toLowerCase().includes(q) ||
          w.definition.toLowerCase().includes(q) ||
          w.group_name.toLowerCase().includes(q) ||
          w.example.toLowerCase().includes(q),
      );
    }

    if (opts.onlyReview) {
      pool = pool.filter((w) => this.needsReview(w.id));
    }

    // Never repeat words the player already knows/mastered unless explicitly requested.
    const includeKnown = Boolean(
      opts.includeKnown || (opts.words && opts.words.length > 0),
    );
    const candidates = includeKnown
      ? pool
      : pool.filter((w) => !this.isMastered(w.id) || this.needsReview(w.id));

    if (!candidates.length) {
      this.state.deck = [];
      this.state.index = 0;
      this.state.tierAllKnown = pool.length > 0;
      this.resetCurrentCardStage();
      this.notifyCardListeners();
      return this.getSnapshot();
    }

    const review: WordEntry[] = [];
    const unseen: WordEntry[] = [];
    const rest: WordEntry[] = [];
    for (const w of candidates) {
      if (this.needsReview(w.id)) review.push(w);
      else if (this.getStat(w.id).seen === 0) unseen.push(w);
      else rest.push(w);
    }
    const maxLen = Math.max(
      1,
      Math.min(50, Math.floor(opts.limit ?? this.setSize)),
    );
    const ordered = [...shuffle(review), ...shuffle(unseen), ...shuffle(rest)];
    this.state.deck = ordered.slice(0, maxLen);
    this.state.index = 0;
    this.resetCurrentCardStage();
    this.notifyCardListeners();
    return this.getSnapshot();
  }

  /** Jumps directly to a specific vocabulary word in the bank. */
  jumpToWord(word: string): GameSnapshot | null {
    const clean = word.trim().toLowerCase();
    if (!clean) return null;
    const entry = WORDS.find((w) => w.word.toLowerCase() === clean);
    if (!entry) return null;

    this.state.setComplete = false;
    this.state.tierAllKnown = false;
    const existingIdx = this.state.deck.findIndex((w) => w.id === entry.id);
    if (existingIdx >= 0) {
      this.state.index = existingIdx;
    } else {
      const insertAt = Math.min(this.state.index, this.state.deck.length);
      this.state.deck.splice(insertAt, 0, entry);
      this.state.index = insertAt;
    }
    this.resetCurrentCardStage();
    this.notifyCardListeners();
    return this.getSnapshot();
  }

  setMode(mode: QuizMode): GameSnapshot {
    this.state.mode = mode;
    if (mode !== 'bank') {
      this.resetCurrentCardStage();
    }
    this.notifyCardListeners();
    return this.getSnapshot();
  }

  revealChoices(): {snapshot: GameSnapshot; revealed: boolean} {
    if (this.state.setComplete || this.state.stage !== 'hidden') {
      return {snapshot: this.getSnapshot(), revealed: false};
    }
    const w = this.state.deck[this.state.index];
    if (!w) {
      return {snapshot: this.getSnapshot(), revealed: false};
    }
    this.state.lastKnownUndo = null;
    this.emit({kind: 'sound', sound: 'reveal'});
    this.state.stage = 'choosing';
    if (this.state.mode !== 'type') {
      this.state.options = shuffle([w, ...this.pickDistractors(w, 3)]);
    }
    return {snapshot: this.getSnapshot(), revealed: true};
  }

  applyGrade(
    isCorrect: boolean,
    chosenIdx = -1,
    typed = '',
    feedback = '',
  ): GradeSpokenResult {
    if (this.state.setComplete) {
      return {
        ok: false,
        reason: 'Current set is complete. Start the next set.',
      };
    }
    const w = this.state.deck[this.state.index];
    if (!w) return {ok: false, reason: 'No active word on deck.'};
    if (this.state.stage === 'graded') {
      return {
        ok: false,
        reason: `Word "${w.word}" is already graded. Advance to next_card.`,
      };
    }

    this.state.lastKnownUndo = null;
    this.state.lastMissedRepeated = false;
    this.state.stage = 'graded';
    this.state.chosenIndex = chosenIdx;
    this.state.wasCorrect = isCorrect;
    this.state.typedGuess = typed;
    this.state.aiFeedback = feedback;

    const prev = this.getStat(w.id);
    const nextStreak = isCorrect ? prev.streak + 1 : 0;
    const justMastered = isCorrect && !this.isMastered(w.id) && nextStreak >= 2;
    this.state.stats.words[w.id] = {
      seen: prev.seen + 1,
      correct: prev.correct + (isCorrect ? 1 : 0),
      wrong: prev.wrong + (isCorrect ? 0 : 1),
      streak: nextStreak,
      bookmarked: prev.bookmarked,
      known: isCorrect ? prev.known : false,
    };

    this.state.setGradedCount += 1;
    let beatHigh = false;
    if (isCorrect) {
      this.state.setCorrectCount += 1;
      this.state.streak += 1;
      const pts = 100 + Math.min(this.state.streak - 1, 8) * 25;
      this.state.lastPoints = pts;
      this.state.score += pts;
      if (this.state.streak > this.state.stats.bestStreak) {
        this.state.stats.bestStreak = this.state.streak;
      }
      beatHigh = this.state.score > this.state.stats.highScore;
      if (beatHigh) {
        this.state.stats.highScore = this.state.score;
        this.state.hitNewBest = true;
      }
      this.emit({kind: 'floatPoints', text: `+${pts}`});
      if (beatHigh || justMastered || this.state.streak % 5 === 0) {
        this.emit({kind: 'sound', sound: 'fanfare'});
        this.emit({kind: 'confetti', count: beatHigh ? 64 : 40});
      } else {
        this.emit({kind: 'sound', sound: 'correct', streak: this.state.streak});
      }
    } else {
      this.state.streak = 0;
      this.state.lastPoints = 0;
      if (!this.state.setMissedIds.includes(w.id)) {
        this.state.setMissedIds.push(w.id);
      }
      const alreadyQueuedAhead = this.state.deck
        .slice(this.state.index + 1)
        .some((item) => item.id === w.id);
      const copiesInSet = this.state.deck.filter(
        (item) => item.id === w.id,
      ).length;
      if (!alreadyQueuedAhead && copiesInSet < MAX_SET_COPIES_PER_WORD) {
        const insertAt = Math.min(
          this.state.index + RETRY_OFFSET,
          this.state.deck.length,
        );
        this.state.deck.splice(insertAt, 0, w);
        this.state.lastMissedRepeated = true;
      }
      this.emit({kind: 'sound', sound: 'wrong'});
    }

    this.emit({kind: 'persist'});
    return {
      ok: true,
      word: w.word,
      correct: isCorrect,
      pointsAwarded: this.state.lastPoints,
      score: this.state.score,
      streak: this.state.streak,
      highScore: this.state.stats.highScore,
      newHighScore: beatHigh,
      mastered: this.isMastered(w.id),
      repeatedInSet: this.state.lastMissedRepeated,
    };
  }

  gradeAnswer(
    isCorrect: boolean,
    chosenIdx = -1,
    typed = '',
    feedback = '',
  ): boolean {
    if (this.state.stage !== 'choosing') return false;
    return this.applyGrade(isCorrect, chosenIdx, typed, feedback).ok;
  }

  gradeSpokenAnswer(
    correct: boolean,
    feedback: string,
    spokenSummary = '',
  ): GradeSpokenResult {
    return this.applyGrade(correct, -1, spokenSummary, feedback);
  }

  chooseOption(idx: number): {snapshot: GameSnapshot; graded: boolean} {
    if (this.state.stage !== 'choosing' || this.state.mode === 'type') {
      return {snapshot: this.getSnapshot(), graded: false};
    }
    const w = this.state.deck[this.state.index];
    const opt = this.state.options[idx];
    if (!w || !opt) {
      return {snapshot: this.getSnapshot(), graded: false};
    }
    const graded = this.gradeAnswer(opt.id === w.id, idx);
    return {snapshot: this.getSnapshot(), graded};
  }

  showHint(hint: string): GameSnapshot {
    this.state.hintText = hint.trim();
    return this.getSnapshot();
  }

  stepCard(delta: number): GameSnapshot {
    this.state.lastKnownUndo = null;
    if (!this.state.deck.length) return this.getSnapshot();
    if (delta > 0) {
      if (this.state.setComplete) {
        this.emit({kind: 'sound', sound: 'click'});
        return this.startNextSet();
      }
      if (this.state.index + delta >= this.state.deck.length) {
        if (this.state.setGradedCount > 0 || this.state.setKnownCount > 0) {
          this.state.setComplete = true;
          this.resetCurrentCardStage();
          this.emit({kind: 'sound', sound: 'fanfare'});
          this.emit({kind: 'confetti', count: 50});
          this.notifyCardListeners();
          return this.getSnapshot();
        }
        this.state.index = 0;
      } else {
        this.state.index += delta;
      }
    } else if (delta < 0) {
      if (this.state.setComplete) {
        this.state.setComplete = false;
        this.state.index = this.state.deck.length - 1;
      } else {
        this.state.index = Math.max(0, this.state.index + delta);
      }
    }
    this.emit({kind: 'sound', sound: 'click'});
    this.resetCurrentCardStage();
    this.notifyCardListeners();
    return this.getSnapshot();
  }

  resketch(): GameSnapshot {
    this.emit({kind: 'sound', sound: 'click'});
    this.state.seedOffset += 1;
    return this.getSnapshot();
  }

  toggleBookmark(explicit?: boolean): GameSnapshot {
    this.emit({kind: 'sound', sound: 'click'});
    const w = this.state.deck[this.state.index];
    if (!w || this.state.setComplete) return this.getSnapshot();
    return this.toggleBookmarkById(w.id, explicit);
  }

  toggleBookmarkById(id: number, explicit?: boolean): GameSnapshot {
    const prev = this.getStat(id);
    const next = typeof explicit === 'boolean' ? explicit : !prev.bookmarked;
    this.state.stats.words[id] = {
      ...prev,
      bookmarked: next,
      known: next ? false : prev.known,
    };
    this.emit({kind: 'persist'});
    return this.getSnapshot();
  }

  /**
   * Marks the active card as already known (removing it from review and from the rest
   * of this set, with single-step undo) or unmarks it when `known` is `false`.
   */
  markCurrentKnown(known = true): GameSnapshot {
    if (this.state.setComplete) return this.getSnapshot();
    const w = this.state.deck[this.state.index];
    if (!w) return this.getSnapshot();
    if (!known) {
      this.emit({kind: 'sound', sound: 'click'});
      return this.setKnownById(w.id, false);
    }

    const existing = this.state.stats.words[w.id];
    this.state.lastKnownUndo = {
      word: w,
      previousStat: existing ? {...existing} : undefined,
      deck: this.state.deck.slice(),
      index: this.state.index,
      setKnownCount: this.state.setKnownCount,
      setComplete: this.state.setComplete,
    };

    const prev = this.getStat(w.id);
    this.state.stats.words[w.id] = {...prev, known: true, bookmarked: false};
    this.state.setKnownCount += 1;

    if (this.removeFromRestOfSet(w.id)) {
      this.state.setComplete = true;
      this.emit({kind: 'sound', sound: 'fanfare'});
      this.emit({kind: 'confetti', count: 40});
    } else {
      this.emit({kind: 'sound', sound: 'click'});
    }

    this.resetCurrentCardStage();
    this.emit({kind: 'persist'});
    this.notifyCardListeners();
    return this.getSnapshot();
  }

  /** Reverts the most recent `markCurrentKnown` action and restores the card in place. */
  undoMarkKnown(): GameSnapshot {
    const undo = this.state.lastKnownUndo;
    if (!undo) return this.getSnapshot();

    if (undo.previousStat) {
      this.state.stats.words[undo.word.id] = {...undo.previousStat};
    } else {
      delete this.state.stats.words[undo.word.id];
    }
    this.state.deck = undo.deck.slice();
    this.state.index = undo.index;
    this.state.setKnownCount = undo.setKnownCount;
    this.state.setComplete = undo.setComplete;
    this.state.lastKnownUndo = null;
    this.resetCurrentCardStage();
    this.emit({kind: 'sound', sound: 'click'});
    this.emit({kind: 'persist'});
    this.notifyCardListeners();
    return this.getSnapshot();
  }

  /** Toggles or sets whether a word is known from the Word List (or programmatically). */
  setKnownById(id: number, explicit?: boolean): GameSnapshot {
    const prev = this.getStat(id);
    const next =
      typeof explicit === 'boolean' ? explicit : !this.isMastered(id);
    // The undo snapshot holds the deck as it was, so it is stale once known flags change here.
    this.state.lastKnownUndo = null;
    if (next) {
      this.state.stats.words[id] = {...prev, known: true, bookmarked: false};
      const inRestOfSet =
        !this.state.setComplete &&
        this.state.deck.slice(this.state.index).some((item) => item.id === id);
      if (inRestOfSet) {
        this.state.setKnownCount += 1;
        // Same rule as markCurrentKnown: when no cards are left, the set is complete.
        if (this.removeFromRestOfSet(id)) {
          this.state.setComplete = true;
        }
      }
    } else {
      this.state.stats.words[id] = {
        ...prev,
        known: false,
        streak: prev.streak >= 2 ? 0 : prev.streak,
      };
    }
    this.emit({kind: 'persist'});
    return this.getSnapshot();
  }

  /**
   * Drops `id` from the current card onward (cards already passed stay for Back).
   * Returns true when that leaves no card at the current position.
   */
  private removeFromRestOfSet(id: number): boolean {
    const currentRemoved = this.state.deck[this.state.index]?.id === id;
    const before = this.state.deck.slice(0, this.state.index);
    const after = this.state.deck
      .slice(this.state.index)
      .filter((item) => item.id !== id);
    this.state.deck = [...before, ...after];
    // A different word now sits at this position, so the old card's answer state must not carry over.
    if (currentRemoved) this.resetCurrentCardStage();
    return this.state.index >= this.state.deck.length;
  }

  /**
   * Starts the set that follows a finished one, staying in the active word group. A cleared
   * review list goes back to all words still to learn; known words are only practiced when
   * a level has nothing else left.
   */
  startNextSet(): GameSnapshot {
    const tier = this.state.tier;
    const group = this.state.group;
    if (tier === 'review' && this.countReview(group) === 0) {
      return this.buildDeck('all', group);
    }
    const includeKnown =
      this.state.tierAllKnown || this.countRemainingInTier(tier, group) === 0;
    return this.buildDeck(tier, group, {includeKnown});
  }

  setTheme(dark: boolean): GameSnapshot {
    this.emit({kind: 'sound', sound: 'click'});
    this.state.dark = dark;
    this.emit({kind: 'persist'});
    return this.getSnapshot();
  }

  /** Restores a saved sound preference without playing a click or re-persisting it. */
  restoreSound(enabled: boolean): void {
    this.soundEnabled = enabled;
  }

  setSound(enabled: boolean): GameSnapshot {
    this.soundEnabled = enabled;
    this.emit({kind: 'persist'});
    if (enabled) this.emit({kind: 'sound', sound: 'click'});
    return this.getSnapshot();
  }

  startNewRun(): GameSnapshot {
    this.emit({kind: 'sound', sound: 'click'});
    this.state.score = 0;
    this.state.streak = 0;
    this.state.hitNewBest = false;
    return this.buildDeck(this.state.tier, this.state.group);
  }

  resetProgress(): void {
    this.state.stats = {words: {}, highScore: 0, bestStreak: 0};
    this.state.score = 0;
    this.state.streak = 0;
    this.state.hitNewBest = false;
    this.emit({kind: 'persist'});
    this.buildDeck('all', 'all');
  }

  exportSaveCode(): string {
    return encodeSaveCode(this.state.stats);
  }

  importSaveCode(code: string): void {
    this.state.stats = mergeSaveCode(code, this.state.stats);
    this.emit({kind: 'persist'});
  }

  filterBankEntries(opts: BankFilterOptions): WordEntry[] {
    const query = (opts.query ?? '').trim().toLowerCase();
    const tier = opts.tier ?? 'all';
    const group = this.resolveGroupId(opts.group ?? 'all');
    const status: BankStatusFilter = opts.status ?? 'all';
    return WORDS.filter((w) => {
      if (tier !== 'all' && String(w.tier) !== tier) return false;
      if (group !== 'all' && w.group !== group) return false;
      const s = this.getStat(w.id);
      if (status === 'unseen' && s.seen > 0) return false;
      if (status === 'mastered' && !this.isMastered(w.id)) return false;
      if (status === 'review' && !this.needsReview(w.id)) return false;
      if (status === 'starred' && !s.bookmarked) return false;
      if (
        query &&
        !w.word.toLowerCase().includes(query) &&
        !w.definition.toLowerCase().includes(query) &&
        !w.group_name.toLowerCase().includes(query)
      ) {
        return false;
      }
      return true;
    });
  }
}
