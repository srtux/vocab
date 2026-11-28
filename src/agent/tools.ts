import {FunctionTool} from '@google/adk';
import {z} from 'zod';
import type {A2UISurfaceHost, StudySurfaceKind} from '../a2ui_slot.ts';
import {appTelemetry, type VocabTelemetry} from '../telemetry/otel.ts';
import type {
  BankStatusFilter,
  GameController,
  QuizMode,
  TierFilterId,
  WordTier,
} from '../types.ts';
import {WORDS, WORD_GROUPS} from '../words.ts';
import type {
  TutorMemoryStore,
  TutorPacing,
  TutorVerbosity,
  UiAccentPreset,
  UiCardScale,
} from './memory.ts';

/** Callback invoked when a tool runs so the transcript can show a pill. */
export type ToolActivityCallback = (label: string) => void;

/** Optional runtime services injected into ADK FunctionTools. */
export interface ToolRuntimeContext {
  memory?: TutorMemoryStore;
  uiHost?: A2UISurfaceHost;
  telemetry?: VocabTelemetry;
  onToolWrap?: <T>(
    name: string,
    args: Record<string, unknown>,
    fn: () => T,
  ) => T;
}

let toolCallSeq = 0;

/**
 * Builds the ADK `FunctionTool` suite that lets the live voice agent inspect quiz
 * state, grade spoken definitions, show hints, remember learner preferences,
 * dynamically adapt the UI, and control every game feature.
 */
export function createVocabTools(
  game: GameController,
  onToolActivity?: ToolActivityCallback,
  runtime: ToolRuntimeContext = {},
): FunctionTool[] {
  const report = (label: string) => onToolActivity?.(label);
  const tel = runtime.telemetry ?? appTelemetry;

  function runTracked<T>(
    name: string,
    args: Record<string, unknown>,
    fn: () => T,
  ): T {
    const callId = `call_${++toolCallSeq}`;
    let serializedArgs: string | undefined;
    try {
      serializedArgs = JSON.stringify(args);
    } catch {
      serializedArgs = '[unserializable]';
    }
    const exec = (): T =>
      tel.withSpan(
        `execute_tool ${name}`,
        {
          'gen_ai.operation.name': 'execute_tool',
          'gen_ai.tool.name': name,
          'gen_ai.tool.type': 'function',
          'gen_ai.tool.call.id': callId,
          'gen_ai.tool.call.arguments': serializedArgs,
        },
        (span) => {
          const result = fn();
          try {
            span.setAttribute(
              'gen_ai.tool.call.result',
              JSON.stringify(result),
            );
          } catch {
            // Ignore non-serializable tool returns.
          }
          tel.log('INFO', 'agent.tool.executed', `Executed tool ${name}`, {
            'gen_ai.tool.name': name,
            'gen_ai.tool.call.id': callId,
          });
          return result;
        },
      );

    return runtime.onToolWrap ? runtime.onToolWrap(name, args, exec) : exec();
  }

  return [
    new FunctionTool({
      name: 'get_game_state',
      description:
        'Returns the current vocabulary card (word, part of speech, definition, example, word group, sketch caption), active mode, tier filter, word group filter, revealed choices (if any), score, streak, high score, theme, and sound state.',
      parameters: z.object({}),
      execute: () => runTracked('get_game_state', {}, () => game.getSnapshot()),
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
          .describe('Short, crisp 1-sentence feedback displayed on the card.'),
        spoken_summary: z
          .string()
          .optional()
          .describe('Optional brief paraphrase of what the player answered.'),
      }),
      execute: (args) =>
        runTracked('grade_spoken_answer', args, () => {
          const {correct, feedback, spoken_summary} = args;
          const res = game.gradeSpokenAnswer(
            correct,
            feedback,
            spoken_summary || '',
          );
          if (res.ok) {
            if (!correct && res.word) {
              runtime.memory?.recordMistake(res.word);
            }
            report(
              correct
                ? `✓ Graded "${res.word}" correct (+${res.pointsAwarded} pts)`
                : `✗ Graded "${res.word}" needs review`,
            );
          }
          return res;
        }),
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
      execute: (args) =>
        runTracked('show_hint', args, () => {
          report('Hint shown');
          return game.showHint(args.hint);
        }),
    }),

    new FunctionTool({
      name: 'reveal_choices',
      description:
        'Reveals the 4 multiple-choice options (or the text box in Type Word mode) on the current card.',
      parameters: z.object({}),
      execute: () =>
        runTracked('reveal_choices', {}, () => {
          report('Revealed choices');
          return game.revealChoices();
        }),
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
      execute: (args) =>
        runTracked('choose_option', args, () => {
          report(`Picked choice #${args.option_number}`);
          return game.chooseOption(args.option_number - 1);
        }),
    }),

    new FunctionTool({
      name: 'next_card',
      description:
        'Advances to the next word in the deck and returns the new card snapshot.',
      parameters: z.object({}),
      execute: () =>
        runTracked('next_card', {}, () => {
          runtime.uiHost?.clear();
          const snap = game.stepCard(1);
          report(
            snap.currentWord
              ? `→ Next: ${snap.currentWord.word}`
              : 'Set complete',
          );
          return snap;
        }),
    }),

    new FunctionTool({
      name: 'prev_card',
      description:
        'Goes back to the previous word in the deck and returns its snapshot.',
      parameters: z.object({}),
      execute: () =>
        runTracked('prev_card', {}, () => {
          runtime.uiHost?.clear();
          const snap = game.stepCard(-1);
          report(`← Prev: ${snap.currentWord?.word ?? ''}`);
          return snap;
        }),
    }),

    new FunctionTool({
      name: 'shuffle_deck',
      description:
        'Shuffles the current tier and group deck and jumps to the new first card.',
      parameters: z.object({}),
      execute: () =>
        runTracked('shuffle_deck', {}, () => {
          runtime.uiHost?.clear();
          const snap = game.buildDeck(game.state.tier, game.state.group);
          report('Shuffled deck');
          return snap;
        }),
    }),

    new FunctionTool({
      name: 'resketch_drawing',
      description:
        "Redraws the current word's hand-drawn Canvas sketch with a fresh pen-stroke variation.",
      parameters: z.object({}),
      execute: () =>
        runTracked('resketch_drawing', {}, () => {
          report('Re-sketched drawing');
          return game.resketch();
        }),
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
      execute: (args) =>
        runTracked('toggle_bookmark', args, () => {
          const snap = game.toggleBookmark(args.bookmarked);
          report(
            snap.currentWord?.bookmarked
              ? '★ Saved for review'
              : '☆ Removed from review',
          );
          return snap;
        }),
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
      execute: (args) =>
        runTracked('mark_known', args, () => {
          const before = game.getSnapshot();
          if (!before.currentWord) return before;
          const mark = args.known ?? true;
          runtime.uiHost?.clear();
          const snap = game.markCurrentKnown(mark);
          report(
            mark
              ? `✓ Marked "${before.currentWord.word}" known`
              : `Unmarked "${before.currentWord.word}"`,
          );
          return snap;
        }),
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
      execute: (args) =>
        runTracked('set_mode', args, () => {
          const snap = game.setMode(args.mode as QuizMode);
          report(`Mode → ${args.mode}`);
          return snap;
        }),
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
      execute: (args) =>
        runTracked('set_tier', args, () => {
          runtime.uiHost?.clear();
          const snap = game.buildDeck(args.tier as TierFilterId);
          report(`Tier → ${args.tier}`);
          return snap;
        }),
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
      execute: (args) =>
        runTracked('set_group', args, () => {
          runtime.uiHost?.clear();
          const snap = game.setGroup(args.group);
          report(`Group → ${snap.groupName}`);
          return snap;
        }),
    }),

    new FunctionTool({
      name: 'curate_deck',
      description:
        'Dynamically curates a custom practice deck matching what the student asks for (e.g. only hard/Advanced words, top must-know SAT words, multiple thematic groups, specific part of speech, topic keyword, missed review words, or a custom sprint size). Automatically skips words the student already knows or mastered unless include_known=true.',
      parameters: z.object({
        tiers: z
          .array(z.number().int().min(1).max(3))
          .optional()
          .describe(
            'Difficulty tiers to include: 1 (Core), 2 (Intermediate), 3 (Advanced / hard).',
          ),
        groups: z
          .array(z.string())
          .optional()
          .describe(
            'One or more thematic word group IDs or natural names (e.g. ["speech-expression", "Wealth & Poverty"]).',
          ),
        top_sat: z
          .boolean()
          .optional()
          .describe(
            'True to prioritize the top must-know core SAT vocabulary words.',
          ),
        part_of_speech: z
          .string()
          .optional()
          .describe(
            'Filter by part of speech (e.g. "adjective", "verb", "noun").',
          ),
        topic_query: z
          .string()
          .optional()
          .describe(
            'Keyword to match across word, definition, group name, or example.',
          ),
        words: z
          .array(z.string())
          .optional()
          .describe('Explicit list of specific vocabulary words to drill.'),
        only_review: z
          .boolean()
          .optional()
          .describe('True to drill only missed or saved review words.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe(
            'Number of words in the curated sprint (1-50, default 10).',
          ),
        include_known: z
          .boolean()
          .optional()
          .describe(
            'False by default so known/mastered words are never repeated; set true only if the student explicitly asks to review known words.',
          ),
      }),
      execute: (args) =>
        runTracked('curate_deck', args, () => {
          runtime.uiHost?.clear();
          const validTiers = args.tiers?.filter(
            (t): t is WordTier => t === 1 || t === 2 || t === 3,
          );
          const snap = game.curateDeck({
            tiers: validTiers && validTiers.length > 0 ? validTiers : undefined,
            groups: args.groups,
            topSat: args.top_sat,
            partOfSpeech: args.part_of_speech,
            topicQuery: args.topic_query,
            words: args.words,
            onlyReview: args.only_review,
            limit: args.limit,
            includeKnown: args.include_known,
          });
          report(`Curated ${snap.deckLength}-word deck`);
          return snap;
        }),
    }),

    new FunctionTool({
      name: 'list_word_groups',
      description:
        'Lists all 32 thematic SAT word groups with total word count and how many unlearned words remain in each group so you can recommend or curate the best group.',
      parameters: z.object({}),
      execute: () =>
        runTracked('list_word_groups', {}, () => {
          const remainingByGroup = new Map<string, number>();
          for (const w of WORDS) {
            const st = game.getStat(w.id);
            if (!st.known && st.streak < 2) {
              remainingByGroup.set(
                w.group,
                (remainingByGroup.get(w.group) ?? 0) + 1,
              );
            }
          }
          return {
            totalWords: WORDS.length,
            groups: WORD_GROUPS.map((g) => ({
              id: g.id,
              name: g.name,
              total: g.count,
              remaining: remainingByGroup.get(g.id) ?? 0,
            })),
          };
        }),
    }),

    new FunctionTool({
      name: 'jump_to_word',
      description:
        'Jumps immediately to a specific vocabulary word from the 1,182-word SAT bank and displays it on screen.',
      parameters: z.object({
        word: z.string().describe('The exact vocabulary word to jump to.'),
      }),
      execute: (args) =>
        runTracked('jump_to_word', args, () => {
          runtime.uiHost?.clear();
          const snap = game.jumpToWord(args.word);
          if (!snap) {
            return {
              ok: false,
              reason: `Word "${args.word}" is not in the bank.`,
            };
          }
          report(`→ Word: ${snap.currentWord?.word ?? args.word}`);
          return snap;
        }),
    }),

    new FunctionTool({
      name: 'set_theme',
      description: 'Switches between light mode and dark mode.',
      parameters: z.object({
        dark: z
          .boolean()
          .describe('True for dark theme, false for light theme.'),
      }),
      execute: (args) =>
        runTracked('set_theme', args, () => {
          const snap = game.setTheme(args.dark);
          report(args.dark ? 'Theme → Dark' : 'Theme → Light');
          return snap;
        }),
    }),

    new FunctionTool({
      name: 'set_sound',
      description: 'Turns quiz sound effects on or mutes them.',
      parameters: z.object({
        enabled: z
          .boolean()
          .describe('True to enable sound effects, false to mute.'),
      }),
      execute: (args) =>
        runTracked('set_sound', args, () => {
          const snap = game.setSound(args.enabled);
          report(args.enabled ? 'SFX → On' : 'SFX → Muted');
          return snap;
        }),
    }),

    new FunctionTool({
      name: 'start_new_run',
      description:
        "Resets the current run's score and streak to 0 (keeping High Score and word mastery) and shuffles a fresh deck.",
      parameters: z.object({}),
      execute: () =>
        runTracked('start_new_run', {}, () => {
          runtime.uiHost?.clear();
          const snap = game.startNewRun();
          report('Started new run');
          return snap;
        }),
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
      execute: (args) =>
        runTracked('filter_word_bank', args, () => {
          const res = game.filterBank({
            query: args.query,
            tier: args.tier,
            group: args.group,
            status: args.status as BankStatusFilter | undefined,
            hideMeanings: args.hide_meanings,
          });
          report(`Bank filter (${res.shownCount}/${res.totalCount})`);
          return res;
        }),
    }),

    new FunctionTool({
      name: 'save_memory',
      description:
        'Persists learner preferences (verbosity, spelling new words, auto-advance, pacing, language), study goals, or personal learning notes across sessions.',
      parameters: z.object({
        verbosity: z
          .enum(['ultra-brief', 'concise', 'detailed'])
          .optional()
          .describe('How brief or detailed spoken turns should be.'),
        spell_new_words: z
          .boolean()
          .optional()
          .describe('Whether to spell each new word aloud when presenting it.'),
        auto_advance: z
          .boolean()
          .optional()
          .describe(
            'Whether to automatically advance to the next card after grading.',
          ),
        pacing: z
          .enum(['fast', 'normal', 'relaxed'])
          .optional()
          .describe('Preferred drilling speed.'),
        language: z
          .string()
          .optional()
          .describe('Preferred language code (e.g. "en").'),
        goal: z
          .string()
          .optional()
          .describe('A study goal to remember (e.g. "1600 SAT by May").'),
        note: z
          .string()
          .optional()
          .describe(
            'A note about the learner (e.g. "Prefers Latin roots", "Confuses affect/effect").',
          ),
        tag: z
          .string()
          .optional()
          .describe('Optional short category tag for the note.'),
      }),
      execute: (args) =>
        runTracked('save_memory', args, () => {
          if (!runtime.memory) {
            return {ok: false, reason: 'Memory store unavailable.'};
          }
          runtime.memory.updatePreferences({
            verbosity: args.verbosity as TutorVerbosity | undefined,
            spellNewWords: args.spell_new_words,
            autoAdvance: args.auto_advance,
            pacing: args.pacing as TutorPacing | undefined,
            language: args.language,
          });
          if (args.goal) runtime.memory.addGoal(args.goal);
          if (args.note) runtime.memory.addNote(args.note, args.tag);
          report('Saved to memory');
          return {ok: true, memory: runtime.memory.getSnapshot()};
        }),
    }),

    new FunctionTool({
      name: 'recall_memory',
      description:
        'Reads the learner memory profile: saved preferences, goals, personal notes, recent tricky words, and active UI adaptations.',
      parameters: z.object({}),
      execute: () =>
        runTracked('recall_memory', {}, () => {
          if (!runtime.memory) {
            return {ok: false, reason: 'Memory store unavailable.'};
          }
          return {ok: true, memory: runtime.memory.getSnapshot()};
        }),
    }),

    new FunctionTool({
      name: 'forget_memory',
      description:
        'Deletes matching goals, notes, or mistake entries from learner memory, or clears all memory when clear_all=true.',
      parameters: z.object({
        query: z
          .string()
          .optional()
          .describe('Substring matching the note/goal/word to remove.'),
        clear_all: z
          .boolean()
          .optional()
          .describe('Set true to reset all saved learner memory.'),
      }),
      execute: (args) =>
        runTracked('forget_memory', args, () => {
          if (!runtime.memory) {
            return {ok: false, reason: 'Memory store unavailable.'};
          }
          const memory = runtime.memory.forget(
            args.query,
            Boolean(args.clear_all),
          );
          report(args.clear_all ? 'Cleared memory' : 'Updated memory');
          return {ok: true, memory};
        }),
    }),

    new FunctionTool({
      name: 'adapt_ui',
      description:
        'Dynamically adapts the app UI to match the learner request (text/card size, hiding sketches for harder recall, focus mode hiding distractions, color accent preset, or resetting layout). Persists across sessions.',
      parameters: z.object({
        card_scale: z
          .enum(['compact', 'normal', 'large'])
          .optional()
          .describe('Card text and layout scale.'),
        show_sketch: z
          .boolean()
          .optional()
          .describe('Show or hide the hint illustration on quiz cards.'),
        show_group_badge: z
          .boolean()
          .optional()
          .describe('Show or hide the thematic word group pill on quiz cards.'),
        focus_mode: z
          .boolean()
          .optional()
          .describe(
            'True to hide non-essential chrome for distraction-free drilling.',
          ),
        accent_preset: z
          .enum(['default', 'calm', 'high-contrast', 'warm'])
          .optional()
          .describe('Color/contrast palette preset.'),
        reset: z
          .boolean()
          .optional()
          .describe('Set true to restore all UI adaptations to defaults.'),
      }),
      execute: (args) =>
        runTracked('adapt_ui', args, () => {
          const next = runtime.memory
            ? runtime.memory.updateUiAdaptations({
                cardScale: args.card_scale as UiCardScale | undefined,
                showSketch: args.show_sketch,
                showGroupBadge: args.show_group_badge,
                focusMode: args.focus_mode,
                accentPreset: args.accent_preset as UiAccentPreset | undefined,
                reset: args.reset,
              }).uiAdaptations
            : {
                cardScale: (args.card_scale ?? 'normal') as UiCardScale,
                showSketch: args.show_sketch ?? true,
                showGroupBadge: args.show_group_badge ?? true,
                focusMode: args.focus_mode ?? false,
                accentPreset: (args.accent_preset ??
                  'default') as UiAccentPreset,
              };
          runtime.uiHost?.applyUiAdaptations(next);
          tel.log(
            'INFO',
            'ui.adapted',
            'Adapted UI experience per user request',
            {
              'app.ui.card_scale': next.cardScale,
              'app.ui.show_sketch': next.showSketch,
              'app.ui.focus_mode': next.focusMode,
              'app.ui.accent_preset': next.accentPreset,
            },
          );
          report(args.reset ? 'UI → Default' : 'Adapted UI');
          return {ok: true, uiAdaptations: next};
        }),
    }),

    new FunctionTool({
      name: 'render_study_card',
      description:
        'Renders a dynamic interactive study card right inside the quiz card (etymology roots, side-by-side word comparison, mnemonic hook, or personalized study plan), or clears it with clear=true.',
      parameters: z.object({
        clear: z
          .boolean()
          .optional()
          .describe('Set true to dismiss/clear the active study card.'),
        kind: z
          .enum(['etymology', 'comparison', 'mnemonic', 'study_plan', 'custom'])
          .optional()
          .describe('Visual card layout type.'),
        title: z
          .string()
          .optional()
          .describe('Short card title (required unless clear=true).'),
        subtitle: z.string().optional().describe('Optional concise subtitle.'),
        items: z
          .array(
            z.object({
              label: z.string().describe('Short item heading or root/word.'),
              detail: z.string().describe('Concise explanation.'),
            }),
          )
          .optional()
          .describe('Structured breakdown rows or comparison columns.'),
        chips: z
          .array(z.string())
          .optional()
          .describe('Optional related-word or synonym/antonym chips.'),
        tip: z
          .string()
          .optional()
          .describe('Optional short takeaway note at the bottom.'),
      }),
      execute: (args) =>
        runTracked('render_study_card', args, () => {
          if (!runtime.uiHost) {
            return {ok: false, reason: 'Dynamic UI surface host unavailable.'};
          }
          if (args.clear) {
            runtime.uiHost.clear();
            report('Cleared study card');
            return {ok: true, cleared: true};
          }
          const title = (args.title ?? '').trim() || 'Study Aid';
          const kind = (args.kind ?? 'custom') as StudySurfaceKind;
          runtime.uiHost.mount({
            surfaceId: `surface_${Date.now()}`,
            payload: {
              kind,
              title,
              subtitle: args.subtitle,
              items: args.items,
              chips: args.chips,
              tip: args.tip,
            },
          });
          report(`Card → ${title}`);
          return {ok: true, title, kind};
        }),
    }),
  ];
}
