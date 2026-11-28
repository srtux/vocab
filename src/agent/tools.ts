import {FunctionTool} from '@google/adk';
import {z} from 'zod';
import type {
  BankStatusFilter,
  GameController,
  QuizMode,
  TierFilterId,
} from '../types.ts';

export type ToolActivityCallback = (label: string) => void;

/**
 * Builds the ADK `FunctionTool` suite that lets the live voice agent inspect quiz
 * state, grade spoken definitions, show hints, and control every game UI feature.
 */
export function createVocabTools(
  game: GameController,
  onToolActivity?: ToolActivityCallback,
): FunctionTool[] {
  const report = (label: string) => onToolActivity?.(label);

  return [
    new FunctionTool({
      name: 'get_game_state',
      description:
        'Returns the current vocabulary card (word, part of speech, definition, example, word group, sketch caption), active mode, tier filter, word group filter, revealed choices (if any), score, streak, high score, theme, and sound state.',
      parameters: z.object({}),
      execute: () => game.getSnapshot(),
    }),

    new FunctionTool({
      name: 'grade_spoken_answer',
      description:
        "Grades the player's spoken explanation of the current word. Call this once the player gives a definition attempt (not when they ask for a hint). Updates score, streak, mastery, and reveals the full definition and example sentence on screen.",
      parameters: z.object({
        correct: z
          .boolean()
          .describe(
            'True if the player captured the core meaning of the word, even in their own words.',
          ),
        feedback: z
          .string()
          .describe(
            'Short, encouraging 1-sentence feedback displayed on the card.',
          ),
        spoken_summary: z
          .string()
          .optional()
          .describe('Optional brief paraphrase of what the player answered.'),
      }),
      execute: ({correct, feedback, spoken_summary}) => {
        const res = game.gradeSpokenAnswer(
          correct,
          feedback,
          spoken_summary || '',
        );
        if (res.ok) {
          report(
            correct
              ? `✓ Graded "${res.word}" correct (+${res.pointsAwarded} pts)`
              : `✗ Graded "${res.word}" needs review`,
          );
        }
        return res;
      },
    }),

    new FunctionTool({
      name: 'show_hint',
      description:
        'Displays a helpful hint banner on the current card without revealing the answer. Use when the player asks for a hint or is stuck.',
      parameters: z.object({
        hint: z
          .string()
          .describe(
            'A short clue (e.g. context, synonym nudge, or sketch clue) that does not give away the exact definition.',
          ),
      }),
      execute: ({hint}) => {
        report('Hint shown');
        return game.showHint(hint);
      },
    }),

    new FunctionTool({
      name: 'reveal_choices',
      description:
        'Reveals the 4 multiple-choice options (or the text box in Type Word mode) on the current card.',
      parameters: z.object({}),
      execute: () => {
        report('Revealed choices');
        return game.revealChoices();
      },
    }),

    new FunctionTool({
      name: 'choose_option',
      description:
        'Selects one of the 4 revealed multiple-choice options by number (1 to 4). Call reveal_choices first if options are still hidden.',
      parameters: z.object({
        option_number: z
          .number()
          .int()
          .min(1)
          .max(4)
          .describe(
            'The 1-based option number (1, 2, 3, or 4) the player chose.',
          ),
      }),
      execute: ({option_number}) => {
        report(`Picked choice #${option_number}`);
        return game.chooseOption(option_number - 1);
      },
    }),

    new FunctionTool({
      name: 'next_card',
      description:
        'Advances to the next word in the deck and returns the new card snapshot.',
      parameters: z.object({}),
      execute: () => {
        const snap = game.stepCard(1);
        report(
          snap.currentWord
            ? `→ Next: ${snap.currentWord.word}`
            : 'Set complete',
        );
        return snap;
      },
    }),

    new FunctionTool({
      name: 'prev_card',
      description:
        'Goes back to the previous word in the deck and returns its snapshot.',
      parameters: z.object({}),
      execute: () => {
        const snap = game.stepCard(-1);
        report(`← Prev: ${snap.currentWord?.word ?? ''}`);
        return snap;
      },
    }),

    new FunctionTool({
      name: 'shuffle_deck',
      description:
        'Shuffles the current tier and group deck and jumps to the new first card.',
      parameters: z.object({}),
      execute: () => {
        const snap = game.buildDeck(game.state.tier, game.state.group);
        report('Shuffled deck');
        return snap;
      },
    }),

    new FunctionTool({
      name: 'resketch_drawing',
      description:
        "Redraws the current word's hand-drawn Canvas sketch with a fresh pen-stroke variation.",
      parameters: z.object({}),
      execute: () => {
        report('Re-sketched drawing');
        return game.resketch();
      },
    }),

    new FunctionTool({
      name: 'toggle_bookmark',
      description:
        'Saves (stars) or unsaves the current word in the Review deck.',
      parameters: z.object({
        bookmarked: z
          .boolean()
          .optional()
          .describe(
            'Explicit true to save or false to unsave; omit to toggle.',
          ),
      }),
      execute: ({bookmarked}) => {
        const snap = game.toggleBookmark(bookmarked);
        report(
          snap.currentWord?.bookmarked
            ? '★ Saved for review'
            : '☆ Removed from review',
        );
        return snap;
      },
    }),

    new FunctionTool({
      name: 'mark_known',
      description:
        'Marks the current word as already known so it is removed from review and future practice sets, then moves to the next word. Pass known=false to unmark it.',
      parameters: z.object({
        known: z
          .boolean()
          .optional()
          .describe(
            'True (default) to mark known and remove from review; false to unmark.',
          ),
      }),
      execute: ({known}) => {
        const before = game.getSnapshot();
        // Between sets there is no active word, so there is nothing to mark or report.
        if (!before.currentWord) return before;
        const mark = known ?? true;
        const snap = game.markCurrentKnown(mark);
        report(
          mark
            ? `✓ Marked "${before.currentWord.word}" known`
            : `Unmarked "${before.currentWord.word}"`,
        );
        return snap;
      },
    }),

    new FunctionTool({
      name: 'set_mode',
      description:
        "Switches the active game mode: 'ai' (AI Voice Tutor), 'word2def' (Sketch Quiz), 'blank' (Fill Blank), 'type' (Type Word), or 'bank' (Word List gallery).",
      parameters: z.object({
        mode: z
          .enum(['ai', 'word2def', 'blank', 'type', 'bank'])
          .describe('Target quiz mode.'),
      }),
      execute: ({mode}) => {
        const snap = game.setMode(mode as QuizMode);
        report(`Mode → ${mode}`);
        return snap;
      },
    }),

    new FunctionTool({
      name: 'set_tier',
      description:
        "Filters the quiz deck by difficulty tier: 'all' (every word), '1' (Core), '2' (Intermediate), '3' (Advanced), or 'review' (missed/saved words).",
      parameters: z.object({
        tier: z
          .enum(['all', '1', '2', '3', 'review'])
          .describe('Target tier filter.'),
      }),
      execute: ({tier}) => {
        const snap = game.buildDeck(tier as TierFilterId);
        report(`Tier → ${tier}`);
        return snap;
      },
    }),

    new FunctionTool({
      name: 'set_group',
      description:
        "Filters the quiz deck by thematic SAT word group (e.g. 'all', 'abundance-scarcity', 'speech-expression', or a group name like 'Wealth & Poverty').",
      parameters: z.object({
        group: z
          .string()
          .describe("Target word group ID or name, or 'all' for all groups."),
      }),
      execute: ({group}) => {
        const snap = game.setGroup(group);
        report(`Group → ${snap.groupName}`);
        return snap;
      },
    }),

    new FunctionTool({
      name: 'set_theme',
      description: 'Switches between light mode and dark mode.',
      parameters: z.object({
        dark: z
          .boolean()
          .describe('True for dark theme, false for light theme.'),
      }),
      execute: ({dark}) => {
        const snap = game.setTheme(dark);
        report(dark ? 'Theme → Dark' : 'Theme → Light');
        return snap;
      },
    }),

    new FunctionTool({
      name: 'set_sound',
      description: 'Turns quiz sound effects on or mutes them.',
      parameters: z.object({
        enabled: z
          .boolean()
          .describe('True to enable sound effects, false to mute.'),
      }),
      execute: ({enabled}) => {
        const snap = game.setSound(enabled);
        report(enabled ? 'SFX → On' : 'SFX → Muted');
        return snap;
      },
    }),

    new FunctionTool({
      name: 'start_new_run',
      description:
        "Resets the current run's score and streak to 0 (keeping High Score and word mastery) and shuffles a fresh deck.",
      parameters: z.object({}),
      execute: () => {
        const snap = game.startNewRun();
        report('Started new run');
        return snap;
      },
    }),

    new FunctionTool({
      name: 'filter_word_bank',
      description:
        'Opens the Word List and filters it by search query, tier, word group, mastery status, or meaning visibility.',
      parameters: z.object({
        query: z
          .string()
          .optional()
          .describe('Search substring matching word, definition, or group.'),
        tier: z
          .enum(['all', '1', '2', '3'])
          .optional()
          .describe('Filter bank by tier.'),
        group: z
          .string()
          .optional()
          .describe("Filter bank by word group ID or name (or 'all')."),
        status: z
          .enum(['all', 'unseen', 'mastered', 'review', 'starred'])
          .optional()
          .describe('Filter bank by learning status.'),
        hide_meanings: z
          .boolean()
          .optional()
          .describe(
            'True to hide meanings until clicked; false to show all meanings.',
          ),
      }),
      execute: ({query, tier, group, status, hide_meanings}) => {
        const res = game.filterBank({
          query,
          tier,
          group,
          status: status as BankStatusFilter | undefined,
          hideMeanings: hide_meanings,
        });
        report(`Bank filter (${res.shownCount}/${res.totalCount})`);
        return res;
      },
    }),
  ];
}
