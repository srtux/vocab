import {makeEl, requireEl} from '../dom.ts';
import {renderWordDrawing, WORD_SCENES} from '../drawings/index.ts';
import type {QuizEngine} from '../quiz_engine.ts';
import type {QuizMode, TierFilterId} from '../types.ts';
import {WORD_GROUPS, WORDS} from '../words.ts';
import {
  blankedExample,
  highlightedExample,
  tierSwatchClass,
} from './text_fragments.ts';

const NAV_IDS: Record<QuizMode, string> = {
  word2def: 'nav-word2def',
  blank: 'nav-blank',
  type: 'nav-type',
  ai: 'nav-ai',
  bank: 'nav-bank',
};

const TIER_FILTERS: ReadonlyArray<{
  id: TierFilterId;
  label: string;
}> = [
  {id: 'all', label: 'All words'},
  {id: '1', label: 'Core'},
  {id: '2', label: 'Intermediate'},
  {id: '3', label: 'Advanced'},
  {id: 'review', label: 'Needs review'},
];

const CHOICE_BADGES = ['btn-sky', 'btn-amber', 'btn-plum', 'btn-teal'] as const;
const TIER_SWATCHES = ['swatch-mint', 'swatch-amber', 'swatch-plum'] as const;

/**
 * Renders the score chip and stats menu, level menu, mode tabs, and active quiz card.
 * Caches DOM handles once so 12fps animation ticks and UI updates avoid repeated lookups.
 */
export class CardView {
  private readonly engine: QuizEngine;

  private readonly playCanvas: HTMLCanvasElement | null;
  private readonly quizCard: HTMLElement | null;
  private readonly viewPlay: HTMLElement;
  private readonly viewBank: HTMLElement;
  private readonly btnTheme: HTMLElement | null;
  private readonly btnSound: HTMLElement | null;
  private readonly tierBar: HTMLElement;
  private readonly tierCurrent: HTMLElement | null;
  private readonly groupBar: HTMLElement | null;
  private readonly groupCurrent: HTMLElement | null;

  private readonly statScore: HTMLElement;
  private readonly statHighScore: HTMLElement;
  private readonly statStreak: HTMLElement;
  private readonly statMastered: HTMLElement;
  private readonly statTotal: HTMLElement | null;
  private readonly statPct: HTMLElement;
  private readonly masteryBar: HTMLElement;
  private readonly newBestTag: HTMLElement;
  private readonly pillHighScore: HTMLElement;

  private readonly cardCounter: HTMLElement;
  private readonly cardActive: HTMLElement;
  private readonly cardSetDone: HTMLElement;
  private readonly setDoneTitle: HTMLElement;
  private readonly setDoneSub: HTMLElement;
  private readonly btnNextSet: HTMLButtonElement;
  private readonly btnReviewSet: HTMLButtonElement;
  private readonly knownUndoBar: HTMLElement;
  private readonly knownUndoText: HTMLElement;
  private readonly cTier: HTMLElement;
  private readonly cGroup: HTMLElement | null;
  private readonly cPos: HTMLElement;
  private readonly cRetry: HTMLElement;
  private readonly cMastery: HTMLElement;
  private readonly btnKnown: HTMLButtonElement;
  private readonly btnStar: HTMLElement;
  private readonly btnPrevCard: HTMLButtonElement;
  private readonly cKicker: HTMLElement;
  private readonly cHeadline: HTMLElement;
  private readonly cSubprompt: HTMLElement;
  private readonly hintBanner: HTMLElement | null;
  private readonly hintText: HTMLElement | null;

  private readonly stageHidden: HTMLElement;
  private readonly stageChoose: HTMLElement;
  private readonly stageGraded: HTMLElement;
  private readonly hiddenSub: HTMLElement;
  private readonly revealLabel: HTMLElement;

  private readonly chooseLabel: HTMLElement;
  private readonly choicesGrid: HTMLElement;
  private readonly typeForm: HTMLElement;
  private readonly typeInput: HTMLInputElement;

  private readonly gradedBanner: HTMLElement;
  private readonly gradedVerdict: HTMLElement;
  private readonly gradedPoints: HTMLElement;
  private readonly gradedCaption: HTMLElement;
  private readonly gradedPicked: HTMLElement | null;
  private readonly gradedDef: HTMLElement;
  private readonly gradedAiFeedback: HTMLElement | null;
  private readonly gradedExample: HTMLElement;

  constructor(engine: QuizEngine) {
    this.engine = engine;
    this.playCanvas = document.getElementById(
      'play-canvas',
    ) as HTMLCanvasElement | null;
    this.quizCard = document.getElementById('quiz-card');
    this.viewPlay = requireEl('view-play');
    this.viewBank = requireEl('view-bank');
    this.btnTheme = document.getElementById('btn-theme');
    this.btnSound = document.getElementById('btn-sound');
    this.tierBar = requireEl('tier-bar');
    this.tierCurrent = document.getElementById('tier-current');
    this.groupBar = document.getElementById('group-bar');
    this.groupCurrent = document.getElementById('group-current');

    this.statScore = requireEl('stat-score');
    this.statHighScore = requireEl('stat-highscore');
    this.statStreak = requireEl('stat-streak');
    this.statMastered = requireEl('stat-mastered');
    this.statTotal = document.getElementById('stat-total');
    this.statPct = requireEl('stat-pct');
    this.masteryBar = requireEl('mastery-bar');
    this.newBestTag = requireEl('new-best-tag');
    this.pillHighScore = requireEl('pill-highscore');

    this.cardCounter = requireEl('card-counter');
    this.cardActive = requireEl('card-active');
    this.cardSetDone = requireEl('card-set-done');
    this.setDoneTitle = requireEl('set-done-title');
    this.setDoneSub = requireEl('set-done-sub');
    this.btnNextSet = requireEl<HTMLButtonElement>('btn-next-set');
    this.btnReviewSet = requireEl<HTMLButtonElement>('btn-review-set');
    this.knownUndoBar = requireEl('known-undo-bar');
    this.knownUndoText = requireEl('known-undo-text');
    this.cTier = requireEl('c-tier');
    this.cGroup = document.getElementById('c-group');
    this.cPos = requireEl('c-pos');
    this.cRetry = requireEl('c-retry');
    this.cMastery = requireEl('c-mastery');
    this.btnKnown = requireEl<HTMLButtonElement>('btn-known');
    this.btnStar = requireEl('btn-star');
    this.btnPrevCard = requireEl<HTMLButtonElement>('btn-prev-card');
    this.cKicker = requireEl('c-kicker');
    this.cHeadline = requireEl('c-headline');
    this.cSubprompt = requireEl('c-subprompt');
    this.hintBanner = document.getElementById('card-hint-banner');
    this.hintText = document.getElementById('card-hint-text');

    this.stageHidden = requireEl('stage-hidden');
    this.stageChoose = requireEl('stage-choose');
    this.stageGraded = requireEl('stage-graded');
    this.hiddenSub = requireEl('hidden-sub');
    this.revealLabel = requireEl('btn-reveal-label');

    this.chooseLabel = requireEl('choose-label');
    this.choicesGrid = requireEl('choices-grid');
    this.typeForm = requireEl('type-form');
    this.typeInput = requireEl<HTMLInputElement>('type-input');

    this.gradedBanner = requireEl('graded-banner');
    this.gradedVerdict = requireEl('graded-verdict');
    this.gradedPoints = requireEl('graded-points');
    this.gradedCaption = requireEl('graded-caption');
    this.gradedPicked = document.getElementById('graded-picked');
    this.gradedDef = requireEl('graded-def');
    this.gradedAiFeedback = document.getElementById('graded-ai-feedback');
    this.gradedExample = requireEl('graded-example');

    if (this.statTotal) {
      this.statTotal.textContent = `/${WORDS.length}`;
    }
  }

  applyTheme(): void {
    const dark = this.engine.state.dark;
    document.documentElement.classList.toggle('dark', dark);
    if (this.btnTheme) {
      this.btnTheme.textContent = dark ? 'Dark mode: On' : 'Dark mode: Off';
      this.btnTheme.setAttribute('aria-pressed', String(dark));
    }
  }

  updateSoundButton(): void {
    if (this.btnSound) {
      const enabled = this.engine.isSoundEnabled;
      this.btnSound.textContent = enabled ? 'Sound: On' : 'Sound: Off';
      this.btnSound.setAttribute('aria-pressed', String(enabled));
    }
  }

  updateModeChrome(): void {
    const mode = this.engine.state.mode;
    for (const [k, id] of Object.entries(NAV_IDS) as Array<
      [QuizMode, string]
    >) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.classList.toggle('is-active', k === mode);
      el.setAttribute('aria-pressed', String(k === mode));
    }
    const isBank = mode === 'bank';
    this.viewPlay.classList.toggle('hidden', isBank);
    this.viewBank.classList.toggle('hidden', !isBank);
  }

  updateScoreboard(): void {
    const state = this.engine.state;
    const mastered = this.engine.countMastered();
    const pct =
      WORDS.length > 0 ? Math.round((mastered / WORDS.length) * 100) : 0;
    this.statScore.textContent = String(state.score);
    this.statHighScore.textContent = String(state.stats.highScore);
    this.statStreak.textContent = String(state.streak);
    this.statMastered.textContent = String(mastered);
    if (this.statTotal) {
      this.statTotal.textContent = `/${WORDS.length}`;
    }
    this.statPct.textContent = `${pct}%`;
    this.masteryBar.style.width = `${pct}%`;
    this.newBestTag.classList.toggle('hidden', !state.hitNewBest);
    this.pillHighScore.classList.toggle('btn-amber', state.hitNewBest);
    this.pillHighScore.classList.toggle('swatch-amber', !state.hitNewBest);
  }

  renderTierBar(): void {
    const currentTier = this.engine.state.tier;
    this.tierBar.replaceChildren(
      ...TIER_FILTERS.map((tf) => {
        const active = currentTier === tf.id;
        // Levels with no words in the active group are disabled; the number shown is what is left to learn.
        const wordsInTier = this.engine.filterWords(tf.id).length;
        const count = this.engine.countRemainingInTier(tf.id);
        return makeEl(
          'button',
          {
            type: 'button',
            className: active ? 'menu-item is-active' : 'menu-item',
            disabled: tf.id !== 'all' && wordsInTier === 0,
            dataset: {tier: tf.id},
            attrs: {'aria-pressed': String(active)},
          },
          makeEl('span', {text: tf.label}),
          makeEl('span', {
            className: 'menu-item-count tabular',
            text: String(count),
          }),
        );
      }),
    );
    if (this.tierCurrent) {
      this.tierCurrent.textContent =
        TIER_FILTERS.find((tf) => tf.id === currentTier)?.label ?? '';
    }
  }

  renderGroupBar(): void {
    const currentGroup = this.engine.state.group;
    if (this.groupBar) {
      const items = [
        {id: 'all', name: 'All groups', count: WORDS.length},
        ...WORD_GROUPS,
      ];
      this.groupBar.replaceChildren(
        ...items.map((g) => {
          const active = currentGroup === g.id;
          return makeEl(
            'button',
            {
              type: 'button',
              className: active ? 'menu-item is-active' : 'menu-item',
              dataset: {group: g.id},
              attrs: {'aria-pressed': String(active)},
            },
            makeEl('span', {text: g.name}),
            makeEl('span', {
              className: 'menu-item-count tabular',
              text: String(g.count),
            }),
          );
        }),
      );
    }
    if (this.groupCurrent) {
      this.groupCurrent.textContent =
        this.engine.resolveGroupName(currentGroup);
    }
  }

  showFloatingPoints(text: string): void {
    if (!this.quizCard) return;
    const el = makeEl('div', {className: 'float-pts font-hand', text});
    this.quizCard.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }

  clearTypePrompt(): void {
    this.typeInput.value = '';
    requireEl('type-hint-text').classList.add('hidden');
  }

  drawActiveSketch(phase = 0): void {
    const state = this.engine.state;
    if (state.setComplete || state.tierAllKnown) return;
    const currentWord = state.deck[state.index];
    if (!currentWord) return;
    renderWordDrawing(this.playCanvas, currentWord, state.seedOffset, phase);
  }

  renderCard(): void {
    const state = this.engine.state;
    const undo = state.lastKnownUndo;
    this.knownUndoBar.classList.toggle('hidden', !undo);
    if (undo) {
      this.knownUndoText.textContent = `Marked "${undo.word.word}" as known.`;
    }

    if (state.setComplete || state.tierAllKnown) {
      this.cardActive.classList.add('hidden');
      this.cardSetDone.classList.remove('hidden');
      const remaining = this.engine.countRemainingInTier(state.tier);
      const reviewCount = this.engine.countReview(state.group);
      this.cardCounter.textContent = state.tierAllKnown
        ? 'All known'
        : 'Set done';
      if (state.tierAllKnown) {
        this.setDoneTitle.textContent = 'You know every word here!';
        this.setDoneSub.textContent =
          'All words here are marked known. Pick another level or group, or practice them again.';
        this.btnNextSet.textContent = 'Practice known words';
      } else {
        this.setDoneTitle.textContent = 'Set complete!';
        const reviewCleared = state.tier === 'review' && reviewCount === 0;
        const parts: string[] = [];
        if (state.setGradedCount > 0) {
          parts.push(
            `${state.setCorrectCount} of ${state.setGradedCount} right`,
          );
        }
        if (state.setKnownCount > 0) {
          parts.push(`${state.setKnownCount} marked known`);
        }
        if (reviewCleared) {
          parts.push('Review list cleared!');
        } else {
          parts.push(
            remaining > 0
              ? `${remaining} left to learn here`
              : 'You know every word here!',
          );
        }
        this.setDoneSub.textContent = parts.join(' · ');
        // Mirrors QuizEngine.startNextSet(): the label says where the button goes.
        this.btnNextSet.textContent = reviewCleared
          ? 'Back to all words →'
          : remaining > 0
            ? 'Next set →'
            : 'Practice known words';
      }
      this.btnReviewSet.classList.toggle(
        'hidden',
        reviewCount === 0 || state.tier === 'review',
      );
      return;
    }

    this.cardActive.classList.remove('hidden');
    this.cardSetDone.classList.add('hidden');

    const w = state.deck[state.index];
    if (!w) return;

    this.cardCounter.textContent = `${state.index + 1} / ${state.deck.length}`;
    this.btnPrevCard.disabled = state.index === 0;
    this.cTier.textContent = w.tier_name;
    const targetSwatch = tierSwatchClass(w.tier);
    for (const swatch of TIER_SWATCHES) {
      this.cTier.classList.toggle(swatch, swatch === targetSwatch);
    }
    if (this.cGroup) {
      this.cGroup.textContent = w.group_name;
    }
    this.cPos.textContent = w.part_of_speech;
    this.cRetry.classList.toggle('hidden', !this.engine.isCurrentRetry());

    const known = this.engine.isMastered(w.id);
    this.cMastery.classList.toggle('hidden', !known);
    this.btnKnown.textContent = known ? '✓ Known' : '✓ Know it';
    this.btnKnown.classList.toggle('is-known', known);
    this.btnKnown.setAttribute('aria-pressed', String(known));

    const starred = this.engine.getStat(w.id).bookmarked;
    this.btnStar.textContent = starred ? '★ Saved' : '☆ Save';
    this.btnStar.classList.toggle('is-on', starred);
    this.btnStar.setAttribute('aria-pressed', String(starred));

    if (state.mode === 'word2def' || state.mode === 'ai') {
      this.cKicker.textContent =
        state.mode === 'ai'
          ? 'Say what this word means'
          : 'What does this word mean?';
      this.cHeadline.textContent = w.word;
      this.cHeadline.classList.remove('hidden');
      this.cSubprompt.classList.add('hidden');
    } else if (state.mode === 'blank') {
      this.cKicker.textContent = 'Which word fits the blank?';
      this.cHeadline.classList.add('hidden');
      this.cSubprompt.replaceChildren(blankedExample(w));
      this.cSubprompt.classList.remove('hidden');
    } else {
      this.cKicker.textContent = 'Spell the word for this sketch';
      this.cHeadline.classList.add('hidden');
      this.cSubprompt.textContent =
        state.stage === 'hidden' ? '' : w.definition;
      this.cSubprompt.classList.toggle('hidden', state.stage === 'hidden');
    }

    if (this.hintBanner && this.hintText) {
      this.hintText.textContent = state.hintText;
      this.hintBanner.classList.toggle('hidden', !state.hintText);
    }

    // One step at a time: the reveal button, then the answer area, then the feedback.
    this.stageHidden.classList.toggle('hidden', state.stage !== 'hidden');
    this.stageChoose.classList.toggle('hidden', state.stage !== 'choosing');
    this.stageGraded.classList.toggle('hidden', state.stage !== 'graded');

    if (state.stage === 'hidden') {
      if (state.mode === 'ai') {
        this.hiddenSub.textContent =
          'Say your answer out loud, or ask Polly for a hint.';
        this.revealLabel.textContent = 'Show 4 choices instead';
      } else if (state.mode === 'word2def') {
        this.hiddenSub.textContent =
          'Think of the meaning first, then check yourself.';
        this.revealLabel.textContent = 'Show choices';
      } else if (state.mode === 'blank') {
        this.hiddenSub.textContent =
          'Guess the missing word first, then check yourself.';
        this.revealLabel.textContent = 'Show choices';
      } else {
        this.hiddenSub.textContent =
          'Study the sketch, then reveal the clue and spell the word.';
        this.revealLabel.textContent = 'Show the clue';
      }
    }

    const isGraded = state.stage === 'graded';
    this.typeInput.disabled = isGraded;
    // A disabled field must not keep focus so Enter-to-advance still works on a graded card.
    if (isGraded && document.activeElement === this.typeInput) {
      this.typeInput.blur();
    }

    if (state.stage === 'choosing') {
      if (state.mode === 'type') {
        this.chooseLabel.textContent = 'Type the word:';
        this.choicesGrid.classList.add('hidden');
        this.typeForm.classList.remove('hidden');
        setTimeout(() => this.typeInput.focus(), 20);
      } else {
        this.typeForm.classList.add('hidden');
        this.choicesGrid.classList.remove('hidden');
        const isBlank = state.mode === 'blank';
        this.chooseLabel.textContent = isBlank
          ? 'Pick the word that fits:'
          : 'Pick the meaning:';

        this.choicesGrid.classList.toggle('grid-2', isBlank);
        this.choicesGrid.classList.toggle('stack-sm', !isBlank);
        this.choicesGrid.replaceChildren(
          ...state.options.map((opt, idx) =>
            makeEl(
              'button',
              {
                type: 'button',
                className: 'choice-card',
                dataset: {choice: idx},
              },
              makeEl('span', {
                className: `num-badge ${CHOICE_BADGES[idx % CHOICE_BADGES.length]} font-hand`,
                text: String(idx + 1),
              }),
              makeEl('span', {
                className: isBlank
                  ? 'font-hand choice-label choice-label-blank'
                  : 'choice-label choice-label-def',
                text: isBlank ? opt.word : opt.definition,
              }),
            ),
          ),
        );
      }
    }

    if (state.stage === 'graded') {
      this.gradedBanner.classList.toggle('choice-correct', state.wasCorrect);
      this.gradedBanner.classList.toggle('choice-wrong', !state.wasCorrect);
      this.gradedVerdict.textContent = state.wasCorrect
        ? `✓ Correct! — ${w.word}`
        : state.typedGuess
          ? `✗ You entered "${state.typedGuess}" — Answer: ${w.word}`
          : `✗ Answer: ${w.word}`;
      this.gradedVerdict.classList.toggle('is-correct', state.wasCorrect);
      this.gradedVerdict.classList.toggle('is-wrong', !state.wasCorrect);

      if (state.wasCorrect) {
        this.gradedPoints.textContent =
          `+${state.lastPoints} pts` +
          (state.streak >= 2 ? ` (${state.streak}x streak!)` : '');
      } else {
        this.gradedPoints.textContent = state.lastMissedRepeated
          ? 'Will repeat in this set'
          : 'Added to review';
      }
      this.gradedPoints.classList.toggle('btn-mint', state.wasCorrect);
      this.gradedPoints.classList.toggle('swatch-coral', !state.wasCorrect);

      if (this.gradedPicked) {
        const picked = state.wasCorrect
          ? undefined
          : state.options[state.chosenIndex];
        this.gradedPicked.textContent = picked
          ? `You picked: ${state.mode === 'blank' ? picked.word : picked.definition}`
          : '';
        this.gradedPicked.classList.toggle('hidden', !picked);
      }

      const spec = WORD_SCENES[w.word];
      this.gradedCaption.textContent = spec ? `Sketch: ${spec[4]}` : '';
      this.gradedDef.textContent = `${w.word} (${w.part_of_speech}): ${w.definition}`;

      if (this.gradedAiFeedback) {
        this.gradedAiFeedback.textContent = state.aiFeedback
          ? `Polly: ${state.aiFeedback}`
          : '';
        this.gradedAiFeedback.classList.toggle('hidden', !state.aiFeedback);
      }
      this.gradedExample.replaceChildren(highlightedExample(w));
    }

    this.drawActiveSketch(0);
  }
}
