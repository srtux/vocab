export type QuizMode = 'word2def' | 'blank' | 'type' | 'ai' | 'bank';
export type QuizStage = 'hidden' | 'choosing' | 'graded';
export type TierFilterId = 'all' | '1' | '2' | '3' | 'review';
export type BankStatusFilter =
  | 'all'
  | 'unseen'
  | 'mastered'
  | 'review'
  | 'starred';
export type WordTier = 1 | 2 | 3;

/** Metadata for one thematic SAT vocabulary group. */
export interface WordGroupInfo {
  readonly id: string;
  readonly name: string;
  readonly count: number;
}

export interface WordEntry {
  readonly id: number;
  readonly word: string;
  readonly part_of_speech: string;
  readonly definition: string;
  readonly example: string;
  readonly tier: WordTier;
  readonly tier_name: string;
  readonly group: string;
  readonly group_name: string;
  readonly topics?: readonly string[];
  readonly pack?: string;
}

export interface WordStat {
  seen: number;
  correct: number;
  wrong: number;
  streak: number;
  bookmarked: boolean;
  known: boolean;
}

export interface KnownUndoRecord {
  word: WordEntry;
  previousStat: WordStat | undefined;
  deck: WordEntry[];
  index: number;
  setKnownCount: number;
  setComplete: boolean;
}

export interface Stats {
  words: Record<number, WordStat>;
  highScore: number;
  bestStreak: number;
}

export interface PersistedState {
  stats: Stats;
  soundEnabled?: boolean;
  dark?: boolean;
}

export interface GameState {
  mode: QuizMode;
  tier: TierFilterId;
  group: string;
  deck: WordEntry[];
  index: number;
  stage: QuizStage;
  options: WordEntry[];
  chosenIndex: number;
  wasCorrect: boolean;
  lastPoints: number;
  typedGuess: string;
  aiFeedback: string;
  hintText: string;
  seedOffset: number;
  score: number;
  streak: number;
  hitNewBest: boolean;
  bankHide: boolean;
  dark: boolean;
  stats: Stats;
  setComplete: boolean;
  tierAllKnown: boolean;
  setGradedCount: number;
  setCorrectCount: number;
  setKnownCount: number;
  setMissedIds: number[];
  lastMissedRepeated: boolean;
  lastKnownUndo: KnownUndoRecord | null;
}

export interface WordSnapshot {
  id: number;
  word: string;
  partOfSpeech: string;
  definition: string;
  example: string;
  tier: number;
  tierName: string;
  group: string;
  groupName: string;
  sketchCaption: string;
  bookmarked: boolean;
  known: boolean;
  mastered: boolean;
  isRetry: boolean;
  seen: number;
  streak: number;
}

export interface GameSnapshot {
  mode: QuizMode;
  tier: TierFilterId;
  group: string;
  groupName: string;
  stage: QuizStage;
  cardPosition: number;
  deckLength: number;
  setComplete: boolean;
  tierAllKnown: boolean;
  score: number;
  streak: number;
  highScore: number;
  bestStreak: number;
  masteredCount: number;
  reviewCount: number;
  dark: boolean;
  soundEnabled: boolean;
  currentWord: WordSnapshot | null;
  revealedChoices: Array<{number: number; text: string}>;
}

export interface GradeSpokenResult {
  ok: boolean;
  word?: string;
  correct?: boolean;
  pointsAwarded?: number;
  score?: number;
  streak?: number;
  highScore?: number;
  newHighScore?: boolean;
  mastered?: boolean;
  repeatedInSet?: boolean;
  reason?: string;
}

export interface BankFilterOptions {
  query?: string;
  tier?: 'all' | '1' | '2' | '3';
  group?: string;
  status?: BankStatusFilter;
  hideMeanings?: boolean;
}

/** Dynamic deck-curation criteria used by the adaptive AI tutor. */
export interface CustomDeckOptions {
  tiers?: readonly WordTier[];
  groups?: readonly string[];
  partOfSpeech?: string;
  topicQuery?: string;
  words?: readonly string[];
  onlyReview?: boolean;
  topSat?: boolean;
  limit?: number;
  includeKnown?: boolean;
}

export interface GameController {
  readonly state: GameState;
  getSnapshot(): GameSnapshot;
  getStat(id: number): WordStat;
  setMode(mode: QuizMode): GameSnapshot;
  buildDeck(
    tierId?: TierFilterId,
    groupId?: string,
    opts?: {includeKnown?: boolean},
  ): GameSnapshot;
  curateDeck(opts: CustomDeckOptions): GameSnapshot;
  jumpToWord(word: string): GameSnapshot | null;
  setGroup(groupId: string): GameSnapshot;
  revealChoices(): GameSnapshot;
  chooseOption(index: number): GameSnapshot;
  gradeAnswer(
    isCorrect: boolean,
    chosenIdx?: number,
    typed?: string,
    feedback?: string,
  ): void;
  gradeSpokenAnswer(
    correct: boolean,
    feedback: string,
    spokenSummary?: string,
  ): GradeSpokenResult;
  showHint(hint: string): GameSnapshot;
  stepCard(delta: number): GameSnapshot;
  resketch(): GameSnapshot;
  toggleBookmark(explicit?: boolean): GameSnapshot;
  markCurrentKnown(known?: boolean): GameSnapshot;
  undoMarkKnown(): GameSnapshot;
  setTheme(dark: boolean): GameSnapshot;
  setSound(enabled: boolean): GameSnapshot;
  startNewRun(): GameSnapshot;
  filterBank(opts: BankFilterOptions): {
    shownCount: number;
    totalCount: number;
    sampleWords: string[];
  };
  exportSaveCode(): string;
  importSaveCode(code: string): void;
  loadState(): void;
  saveState(): void;
  renderCard(): void;
  renderBank(): void;
  onCardChange(listener: (snapshot: GameSnapshot) => void): () => void;
  dispose?(): void;
}

export type TutorStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'muted'
  | 'error';

export interface TranscriptEntry {
  id: string;
  role: 'user' | 'tutor' | 'tool' | 'system';
  text: string;
  final: boolean;
}
