import {SoundEffects} from './audio.ts';
import {requireEl} from './dom.ts';
import {QuizEngine} from './quiz_engine.ts';
import {loadPersistedState, savePersistedState} from './storage.ts';
import {appTelemetry} from './telemetry/otel.ts';
import type {
  BankFilterOptions,
  CustomDeckOptions,
  GameController,
  GameSnapshot,
  GradeSpokenResult,
  QuizMode,
  TierFilterId,
  WordStat,
} from './types.ts';
import {BankView} from './ui/bank_view.ts';
import {CardView} from './ui/card_view.ts';
import {ConfettiOverlay, prefersReducedMotion} from './ui/confetti.ts';
import {isMenuFocused} from './ui/menus.ts';

export {
  isPlainObject,
  MAX_SAVE_CODE_LENGTH,
  sanitizeStats,
  STORAGE_KEY,
  toCount,
} from './storage.ts';

/** Creates and wires the interactive vocabulary quiz controller in the browser DOM. */
export function createGameController(): GameController {
  const sfx = new SoundEffects();
  const confetti = new ConfettiOverlay();

  let cardView: CardView | null = null;
  let bankView: BankView | null = null;

  const engine = new QuizEngine({
    onEvent(event) {
      switch (event.kind) {
        case 'sound':
          if (event.sound === 'click') sfx.click();
          else if (event.sound === 'reveal') sfx.reveal();
          else if (event.sound === 'correct') sfx.correct(event.streak ?? 1);
          else if (event.sound === 'wrong') sfx.wrong();
          else if (event.sound === 'fanfare') sfx.fanfare();
          break;
        case 'confetti':
          confetti.burst(event.count);
          break;
        case 'floatPoints':
          cardView?.showFloatingPoints(event.text);
          break;
        case 'persist':
          saveState();
          break;
      }
    },
  });

  const viewCard = new CardView(engine);
  const viewBank = new BankView(engine);
  cardView = viewCard;
  bankView = viewBank;

  function loadState(): void {
    const prefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const loaded = loadPersistedState(
      typeof localStorage !== 'undefined' ? localStorage : null,
      prefersDark,
    );
    engine.state.stats = loaded.stats;
    if (loaded.dark !== undefined) engine.state.dark = loaded.dark;
    if (loaded.soundEnabled !== undefined) {
      sfx.enabled = loaded.soundEnabled;
      engine.restoreSound(loaded.soundEnabled);
    }
    viewCard.applyTheme();
    viewCard.updateSoundButton();
  }

  function saveState(): void {
    savePersistedState(
      typeof localStorage !== 'undefined' ? localStorage : null,
      {
        stats: engine.state.stats,
        soundEnabled: sfx.enabled,
        dark: engine.state.dark,
      },
    );
  }

  let autoAdvanceTimer: number | undefined;

  function clearAutoAdvance(): void {
    if (autoAdvanceTimer !== undefined) {
      clearTimeout(autoAdvanceTimer);
      autoAdvanceTimer = undefined;
    }
  }

  function syncAfterGrade(autoAdvance = false): void {
    clearAutoAdvance();
    viewCard.updateScoreboard();
    viewCard.renderTierBar();
    viewCard.renderCard();
    if (autoAdvance && engine.state.stage === 'graded') {
      const delayMs = engine.state.wasCorrect ? 1100 : 2100;
      autoAdvanceTimer = window.setTimeout(() => {
        autoAdvanceTimer = undefined;
        if (engine.state.stage === 'graded') {
          stepCard(1);
        }
      }, delayMs);
    }
  }

  function buildDeck(
    tierId: TierFilterId = engine.state.tier,
    groupId: string = engine.state.group,
    opts?: {includeKnown?: boolean},
  ): GameSnapshot {
    clearAutoAdvance();
    return appTelemetry.withSpan(
      'quiz.deck_build',
      {
        'app.quiz.tier': tierId,
        'app.quiz.group': groupId,
        'app.quiz.include_known': Boolean(opts?.includeKnown),
      },
      (span) => {
        const snap = engine.buildDeck(tierId, groupId, opts);
        span.setAttributes({
          'app.deck.length': snap.deckLength,
          'app.quiz.group_name': snap.groupName,
        });
        if (engine.state.mode === 'type') viewCard.clearTypePrompt();
        viewCard.renderTierBar();
        viewCard.renderGroupBar();
        viewCard.renderCard();
        return snap;
      },
    );
  }

  function setGroup(groupId: string): GameSnapshot {
    return buildDeck(engine.state.tier, groupId);
  }

  function curateDeck(opts: CustomDeckOptions): GameSnapshot {
    clearAutoAdvance();
    return appTelemetry.withSpan(
      'quiz.curate_deck',
      {
        'app.quiz.top_sat': Boolean(opts.topSat),
        'app.quiz.only_review': Boolean(opts.onlyReview),
        'app.quiz.topic_query': opts.topicQuery,
        'app.quiz.pos': opts.partOfSpeech,
      },
      (span) => {
        const snap = engine.buildCustomDeck(opts);
        span.setAttribute('app.deck.length', snap.deckLength);
        if (engine.state.mode === 'type') viewCard.clearTypePrompt();
        viewCard.renderTierBar();
        viewCard.renderGroupBar();
        viewCard.renderCard();
        return snap;
      },
    );
  }

  function jumpToWord(word: string): GameSnapshot | null {
    clearAutoAdvance();
    const snap = engine.jumpToWord(word);
    if (!snap) return null;
    appTelemetry.log('INFO', 'quiz.jump_to_word', `Jumped to "${word}"`, {
      'app.word': word,
    });
    if (engine.state.mode === 'type') viewCard.clearTypePrompt();
    viewCard.renderCard();
    return snap;
  }

  function setMode(mode: QuizMode): GameSnapshot {
    clearAutoAdvance();
    const snap = engine.setMode(mode);
    appTelemetry.log('INFO', 'quiz.mode_change', `Switched mode to ${mode}`, {
      'app.quiz.mode': mode,
      'app.quiz.tier': snap.tier,
      'app.quiz.group': snap.group,
    });
    viewCard.updateModeChrome();
    if (mode === 'bank') {
      viewBank.render();
    } else {
      if (mode === 'type') viewCard.clearTypePrompt();
      viewCard.renderCard();
    }
    return snap;
  }

  function revealChoices(): GameSnapshot {
    const {snapshot, revealed} = engine.revealChoices();
    if (!revealed) return snapshot;
    if (engine.state.mode === 'type') {
      viewCard.clearTypePrompt();
    }
    viewCard.renderCard();
    return engine.getSnapshot();
  }

  function chooseOption(idx: number): GameSnapshot {
    const beforeWord = engine.state.deck[engine.state.index]?.word;
    const {graded} = engine.chooseOption(idx);
    if (graded) {
      appTelemetry.log(
        'INFO',
        'quiz.grade',
        `Graded "${beforeWord ?? ''}" via choice #${idx + 1}`,
        {
          'app.word': beforeWord,
          'app.grade.source': 'choice',
          'app.grade.correct': engine.state.wasCorrect,
          'app.grade.points': engine.state.lastPoints,
          'app.streak': engine.state.streak,
        },
      );
      syncAfterGrade(true);
    }
    return engine.getSnapshot();
  }

  function gradeAnswer(
    isCorrect: boolean,
    chosenIdx = -1,
    typed = '',
    feedback = '',
  ): void {
    const beforeWord = engine.state.deck[engine.state.index]?.word;
    if (engine.gradeAnswer(isCorrect, chosenIdx, typed, feedback)) {
      appTelemetry.log(
        'INFO',
        'quiz.grade',
        `Graded "${beforeWord ?? ''}" (${isCorrect ? 'correct' : 'wrong'})`,
        {
          'app.word': beforeWord,
          'app.grade.source': typed ? 'typed' : 'give_up',
          'app.grade.correct': isCorrect,
          'app.grade.points': engine.state.lastPoints,
          'app.streak': engine.state.streak,
        },
      );
      syncAfterGrade(true);
    }
  }

  function gradeSpokenAnswer(
    correct: boolean,
    feedback: string,
    spokenSummary = '',
  ): GradeSpokenResult {
    const res = engine.gradeSpokenAnswer(correct, feedback, spokenSummary);
    if (res.ok) {
      appTelemetry.log(
        'INFO',
        'quiz.grade',
        `Graded spoken answer for "${res.word ?? ''}" (${correct ? 'correct' : 'wrong'})`,
        {
          'app.word': res.word,
          'app.grade.source': 'voice',
          'app.grade.correct': correct,
          'app.grade.points': res.pointsAwarded,
          'app.streak': res.streak,
        },
      );
      syncAfterGrade(false);
    }
    return res;
  }

  function showHint(hint: string): GameSnapshot {
    const snap = engine.showHint(hint);
    viewCard.renderCard();
    return snap;
  }

  function stepCard(delta: number): GameSnapshot {
    clearAutoAdvance();
    const snap = engine.stepCard(delta);
    if (engine.state.mode === 'type') viewCard.clearTypePrompt();
    viewCard.renderCard();
    return snap;
  }

  function resketch(): GameSnapshot {
    const snap = engine.resketch();
    viewCard.renderCard();
    return snap;
  }

  function toggleBookmark(explicit?: boolean): GameSnapshot {
    const snap = engine.toggleBookmark(explicit);
    viewCard.updateScoreboard();
    viewCard.renderTierBar();
    viewCard.renderCard();
    return snap;
  }

  function markCurrentKnown(known = true): GameSnapshot {
    const snap = engine.markCurrentKnown(known);
    viewCard.updateScoreboard();
    viewCard.renderTierBar();
    viewCard.renderCard();
    return snap;
  }

  function undoMarkKnown(): GameSnapshot {
    const snap = engine.undoMarkKnown();
    viewCard.updateScoreboard();
    viewCard.renderTierBar();
    viewCard.renderCard();
    return snap;
  }

  function setTheme(dark: boolean): GameSnapshot {
    const snap = engine.setTheme(dark);
    viewCard.applyTheme();
    return snap;
  }

  function setSound(enabled: boolean): GameSnapshot {
    sfx.enabled = enabled;
    const snap = engine.setSound(enabled);
    viewCard.updateSoundButton();
    return snap;
  }

  function startNewRun(): GameSnapshot {
    const snap = engine.startNewRun();
    viewCard.updateScoreboard();
    viewCard.renderTierBar();
    viewCard.renderCard();
    return snap;
  }

  function filterBank(opts: BankFilterOptions): {
    shownCount: number;
    totalCount: number;
    sampleWords: string[];
  } {
    const res = viewBank.applyFilter(opts);
    if (engine.state.mode !== 'bank') setMode('bank');
    else viewBank.render();
    return res;
  }

  function exportSaveCode(): string {
    return engine.exportSaveCode();
  }

  function importSaveCode(code: string): void {
    engine.importSaveCode(code);
    viewCard.updateScoreboard();
    viewCard.renderTierBar();
    viewBank.render();
  }

  function handleKeyDown(e: KeyboardEvent): void {
    const active = document.activeElement;
    // Menus and disclosures keep their native Space/Enter/arrow behavior.
    if (isMenuFocused(active)) return;
    const tag = active ? active.tagName : '';
    const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (!inInput && (e.key === 'm' || e.key === 'M')) {
      e.preventDefault();
      requireEl('btn-sound').click();
      return;
    }
    if (!inInput && (e.key === 't' || e.key === 'T')) {
      e.preventDefault();
      requireEl('btn-theme').click();
      return;
    }
    if (engine.state.mode === 'bank') return;

    if (engine.state.setComplete || engine.state.tierAllKnown) {
      if (!inInput && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        requireEl('btn-next-set').click();
      } else if (
        !inInput &&
        e.key === 'ArrowLeft' &&
        engine.state.setComplete &&
        engine.state.deck.length > 0
      ) {
        e.preventDefault();
        stepCard(-1);
      }
      return;
    }

    const stage = engine.state.stage;
    if (stage === 'hidden') {
      if (!inInput && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        revealChoices();
      } else if (!inInput && e.key === 'ArrowRight') {
        e.preventDefault();
        stepCard(1);
      } else if (!inInput && e.key === 'ArrowLeft') {
        e.preventDefault();
        stepCard(-1);
      } else if (!inInput && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        resketch();
      } else if (!inInput && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        toggleBookmark();
      } else if (!inInput && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        requireEl('btn-known').click();
      } else if (!inInput && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        buildDeck(engine.state.tier);
      }
      return;
    }

    if (stage === 'choosing') {
      if (inInput) return;
      if (
        engine.state.mode !== 'type' &&
        ['1', '2', '3', '4'].includes(e.key)
      ) {
        e.preventDefault();
        chooseOption(Number(e.key) - 1);
      } else if (
        engine.state.mode === 'type' &&
        (e.key === 'h' || e.key === 'H')
      ) {
        e.preventDefault();
        requireEl('btn-type-hint').click();
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        toggleBookmark();
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        requireEl('btn-known').click();
      }
      return;
    }

    if (stage === 'graded') {
      // Enter stays with the focused input (e.g. submitting the AI tutor text box).
      if (!inInput && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        stepCard(1);
      } else if (!inInput && e.key === 'ArrowRight') {
        e.preventDefault();
        stepCard(1);
      } else if (!inInput && e.key === 'ArrowLeft') {
        e.preventDefault();
        stepCard(-1);
      } else if (!inInput && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        toggleBookmark();
      } else if (!inInput && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        requireEl('btn-known').click();
      }
    }
  }

  let animTimer: number | undefined;

  function wireEvents(): void {
    const modeButtons: Array<[string, QuizMode]> = [
      ['nav-word2def', 'word2def'],
      ['nav-blank', 'blank'],
      ['nav-type', 'type'],
      ['nav-ai', 'ai'],
      ['nav-bank', 'bank'],
    ];
    for (const [id, mode] of modeButtons) {
      requireEl(id).addEventListener('click', () => {
        sfx.click();
        setMode(mode);
      });
    }

    requireEl('btn-sound').addEventListener('click', () =>
      setSound(!sfx.enabled),
    );
    requireEl('btn-theme').addEventListener('click', () =>
      setTheme(!engine.state.dark),
    );
    requireEl('btn-new-run').addEventListener('click', () => startNewRun());

    requireEl('tier-bar').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(
        '[data-tier]',
      );
      if (!btn || btn.disabled) return;
      sfx.click();
      buildDeck(btn.dataset.tier as TierFilterId);
    });

    const groupBar = document.getElementById('group-bar');
    if (groupBar) {
      groupBar.addEventListener('click', (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(
          '[data-group]',
        );
        if (!btn || btn.disabled) return;
        sfx.click();
        setGroup(btn.dataset.group ?? 'all');
      });
    }

    requireEl('btn-shuffle').addEventListener('click', () => {
      sfx.click();
      buildDeck(engine.state.tier);
    });
    document
      .getElementById('btn-reveal-choices')
      ?.addEventListener('click', () => revealChoices());
    requireEl('choices-grid').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(
        '[data-choice]',
      );
      if (!btn || btn.disabled) return;
      chooseOption(Number(btn.dataset.choice));
    });
    requireEl('btn-give-up').addEventListener('click', () =>
      gradeAnswer(false),
    );

    requireEl('type-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (engine.state.stage !== 'choosing') return;
      const val = requireEl<HTMLInputElement>('type-input').value.trim();
      if (!val) return;
      const w = engine.state.deck[engine.state.index];
      if (!w) return;
      gradeAnswer(val.toLowerCase() === w.word.toLowerCase(), -1, val);
    });

    requireEl('btn-type-hint').addEventListener('click', () => {
      if (engine.state.stage !== 'choosing') return;
      sfx.click();
      const w = engine.state.deck[engine.state.index];
      if (!w) return;
      const el = requireEl('type-hint-text');
      el.textContent =
        'Hint: ' +
        w.word[0] +
        ' ' +
        '_ '.repeat(w.word.length - 1).trim() +
        ` (${w.word.length} letters)`;
      el.classList.remove('hidden');
    });

    requireEl('btn-next-card').addEventListener('click', () => stepCard(1));
    requireEl('btn-skip-card').addEventListener('click', () => stepCard(1));
    requireEl('btn-prev-card').addEventListener('click', () => stepCard(-1));
    requireEl('btn-resketch').addEventListener('click', () => resketch());
    requireEl('btn-star').addEventListener('click', () => toggleBookmark());
    requireEl('btn-known').addEventListener('click', () => {
      const w = engine.state.deck[engine.state.index];
      if (!w) return;
      markCurrentKnown(!engine.isMastered(w.id));
    });
    requireEl('btn-known-undo').addEventListener('click', () =>
      undoMarkKnown(),
    );
    requireEl('btn-next-set').addEventListener('click', () => {
      sfx.click();
      engine.startNextSet();
      viewCard.renderTierBar();
      viewCard.renderCard();
    });
    requireEl('btn-review-set').addEventListener('click', () => {
      sfx.click();
      buildDeck('review');
    });

    requireEl('bank-search').addEventListener('input', () => viewBank.render());
    requireEl('bank-tier').addEventListener('change', () => viewBank.render());
    const bankGroup = document.getElementById('bank-group');
    if (bankGroup) {
      bankGroup.addEventListener('change', () => viewBank.render());
    }
    requireEl('bank-status').addEventListener('change', () =>
      viewBank.render(),
    );
    requireEl<HTMLInputElement>('bank-hide').addEventListener('change', (e) => {
      engine.state.bankHide = (e.target as HTMLInputElement).checked;
      viewBank.render();
    });
    requireEl('bank-grid').addEventListener('click', (e) => {
      const knownBtn = (e.target as HTMLElement).closest<HTMLButtonElement>(
        '[data-bank-known]',
      );
      if (knownBtn) {
        sfx.click();
        engine.setKnownById(Number(knownBtn.dataset.bankKnown));
        viewCard.updateScoreboard();
        viewCard.renderTierBar();
        viewBank.render();
        return;
      }
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(
        '[data-bank-star]',
      );
      if (!btn) return;
      sfx.click();
      engine.toggleBookmarkById(Number(btn.dataset.bankStar));
      viewCard.updateScoreboard();
      viewCard.renderTierBar();
      viewBank.render();
    });

    requireEl('btn-export-code').addEventListener('click', async () => {
      const code = exportSaveCode();
      const status = requireEl('code-status');
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(code);
          status.textContent = 'Save code copied to clipboard!';
        } else {
          throw new Error('no clipboard');
        }
      } catch {
        status.textContent = 'Save code (copy manually): ' + code;
      }
      status.classList.remove('hidden');
    });
    requireEl('btn-import-toggle').addEventListener('click', () => {
      requireEl('import-box').classList.toggle('hidden');
    });
    requireEl('btn-import-apply').addEventListener('click', () => {
      const status = requireEl('code-status');
      try {
        importSaveCode(requireEl<HTMLInputElement>('import-input').value);
        status.textContent = `Loaded! High Score: ${engine.state.stats.highScore}`;
        requireEl('import-box').classList.add('hidden');
      } catch {
        status.textContent = 'Could not read that save code.';
      }
      status.classList.remove('hidden');
    });
    requireEl('btn-reset-ask').addEventListener('click', () => {
      const rc = requireEl('reset-confirm');
      rc.classList.remove('hidden');
    });
    requireEl('btn-reset-no').addEventListener('click', () => {
      requireEl('reset-confirm').classList.add('hidden');
    });
    requireEl('btn-reset-yes').addEventListener('click', () => {
      engine.resetProgress();
      viewCard.updateScoreboard();
      viewCard.renderTierBar();
      viewCard.renderGroupBar();
      viewCard.renderCard();
      viewBank.render();
      requireEl('reset-confirm').classList.add('hidden');
    });

    document.addEventListener('keydown', handleKeyDown);

    // Gentle 12fps living animation on the active sketch canvas when motion is allowed.
    if (!prefersReducedMotion()) {
      animTimer = window.setInterval(() => {
        if (
          engine.state.mode !== 'bank' &&
          engine.state.deck[engine.state.index] &&
          !document.hidden
        ) {
          viewCard.drawActiveSketch((Date.now() / 1000) % 62.8);
        }
      }, 85);
    }

    window.addEventListener('beforeunload', dispose);
    window.addEventListener('resize', () => {
      if (engine.state.mode === 'bank') {
        viewBank.redrawVisible();
      } else {
        viewCard.drawActiveSketch(0);
      }
    });
  }

  function dispose(): void {
    clearAutoAdvance();
    if (animTimer !== undefined) {
      clearInterval(animTimer);
      animTimer = undefined;
    }
    bankView?.dispose();
    sfx.dispose();
  }

  loadState();
  wireEvents();
  viewCard.updateScoreboard();
  buildDeck('all');
  setMode('word2def');

  return {
    state: engine.state,
    getSnapshot: () => engine.getSnapshot(),
    getStat: (id: number): WordStat => engine.getStat(id),
    setMode,
    buildDeck,
    curateDeck,
    jumpToWord,
    setGroup,
    revealChoices,
    chooseOption,
    gradeAnswer,
    gradeSpokenAnswer,
    showHint,
    stepCard,
    resketch,
    toggleBookmark,
    markCurrentKnown,
    undoMarkKnown,
    setTheme,
    setSound,
    startNewRun,
    filterBank,
    exportSaveCode,
    importSaveCode,
    loadState,
    saveState,
    renderCard: () => viewCard.renderCard(),
    renderBank: () => viewBank.render(),
    onCardChange: (listener) => engine.onCardChange(listener),
    dispose,
  };
}
