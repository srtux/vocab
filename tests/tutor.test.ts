import {describe, expect, it} from 'vitest';
import {TutorMemoryStore} from '../src/agent/memory.ts';
import {createVocabTools} from '../src/agent/tools.ts';
import {
  buildSystemInstruction,
  DEFAULT_LIVE_MODEL,
  VocabLiveTutor,
} from '../src/agent/tutor.ts';
import {QuizEngine} from '../src/quiz_engine.ts';
import {VocabTelemetry} from '../src/telemetry/otel.ts';
import type {
  BankFilterOptions,
  GameController,
  QuizMode,
  TierFilterId,
  TutorStatus,
} from '../src/types.ts';
import {WORDS} from '../src/words.ts';

function createHeadlessGame(): GameController {
  const engine = new QuizEngine();
  engine.buildDeck('all');
  return {
    state: engine.state,
    getSnapshot: () => engine.getSnapshot(),
    getStat: (id) => engine.getStat(id),
    setMode: (mode: QuizMode) => engine.setMode(mode),
    buildDeck: (
      tier?: TierFilterId,
      group?: string,
      opts?: {includeKnown?: boolean},
    ) => engine.buildDeck(tier, group, opts),
    curateDeck: (opts) => engine.buildCustomDeck(opts),
    jumpToWord: (word) => engine.jumpToWord(word),
    setGroup: (group: string) => engine.setGroup(group),
    revealChoices: () => engine.revealChoices().snapshot,
    chooseOption: (idx: number) => engine.chooseOption(idx).snapshot,
    gradeAnswer: (ok, idx, typed, fb) => {
      engine.gradeAnswer(ok, idx, typed, fb);
    },
    gradeSpokenAnswer: (ok, fb, summary) =>
      engine.gradeSpokenAnswer(ok, fb, summary),
    showHint: (hint) => engine.showHint(hint),
    stepCard: (delta) => engine.stepCard(delta),
    resketch: () => engine.resketch(),
    toggleBookmark: (explicit) => engine.toggleBookmark(explicit),
    markCurrentKnown: (known) => engine.markCurrentKnown(known),
    undoMarkKnown: () => engine.undoMarkKnown(),
    setTheme: (dark) => engine.setTheme(dark),
    setSound: (enabled) => engine.setSound(enabled),
    startNewRun: () => engine.startNewRun(),
    filterBank: (opts: BankFilterOptions) => {
      const list = engine.filterBankEntries(opts);
      return {
        shownCount: list.length,
        totalCount: WORDS.length,
        sampleWords: list.slice(0, 8).map((w) => w.word),
      };
    },
    exportSaveCode: () => engine.exportSaveCode(),
    importSaveCode: (code) => engine.importSaveCode(code),
    loadState: () => {},
    saveState: () => {},
    renderCard: () => {},
    renderBank: () => {},
    onCardChange: (listener) => engine.onCardChange(listener),
  };
}

describe('VocabLiveTutor and ADK FunctionTools', () => {
  it('registers all 26 tools, emits OTel execute_tool spans, and mutates state/memory/UI cleanly', async () => {
    const game = createHeadlessGame();
    const toolLogs: string[] = [];
    const memory = new TutorMemoryStore(null);
    const telemetry = new VocabTelemetry({storage: null});
    let lastMountedTitle = '';
    let lastAppliedScale = '';
    const uiHost = {
      container: {} as HTMLElement,
      mount(msg: {surfaceId: string; payload: unknown}) {
        lastMountedTitle = String(
          (msg.payload as {title?: string}).title ?? '',
        );
      },
      applyUiAdaptations(a: {cardScale: string}) {
        lastAppliedScale = a.cardScale;
      },
      clear() {
        lastMountedTitle = '';
      },
    };
    const tools = createVocabTools(game, (label) => toolLogs.push(label), {
      memory,
      uiHost,
      telemetry,
    });
    const byName = new Map(tools.map((t) => [t.name, t]));

    expect(tools.length).toBe(26);

    const runTool = (name: string, args: Record<string, unknown>) => {
      const tool = byName.get(name)!;
      type ToolContext = Parameters<typeof tool.runAsync>[0]['toolContext'];
      return tool.runAsync({
        args,
        toolContext: undefined as unknown as ToolContext,
      });
    };

    const groupRes = (await runTool('set_group', {
      group: 'abundance-scarcity',
    })) as {group: string; groupName: string};
    expect(groupRes.group).toBe('abundance-scarcity');
    expect(groupRes.groupName).toBe('Abundance & Scarcity');

    const hintRes = await runTool('show_hint', {hint: 'Check the prefix.'});
    expect((hintRes as {stage: string}).stage).toBe('choosing');
    expect(game.state.hintText).toBe('Check the prefix.');

    const gradeRes = (await runTool('grade_spoken_answer', {
      correct: true,
      feedback: 'Nice paraphrase!',
    })) as {ok: boolean; pointsAwarded: number};
    expect(gradeRes.ok).toBe(true);
    expect(gradeRes.pointsAwarded).toBe(100);
    expect(toolLogs.length).toBe(3);

    const wordBefore = game.getSnapshot().currentWord!.word;
    const knownRes = (await runTool('mark_known', {known: true})) as {
      currentWord: {word: string} | null;
      masteredCount: number;
    };
    expect(knownRes.masteredCount).toBe(1);
    expect(knownRes.currentWord?.word !== wordBefore).toBe(true);
    expect(toolLogs.length).toBe(4);

    // Between sets there is no active word: mark_known does nothing and reports nothing.
    game.state.setComplete = true;
    const idle = (await runTool('mark_known', {})) as {
      currentWord: unknown;
    };
    expect(idle.currentWord).toBeNull();
    expect(toolLogs.length).toBe(4);

    // Dynamic memory, UI adaptation, and study card tools.
    const memRes = (await runTool('save_memory', {
      spell_new_words: false,
      goal: '1600 SAT',
      note: 'Prefers Latin roots',
      tag: 'style',
    })) as {ok: boolean};
    expect(memRes.ok).toBe(true);
    expect(memory.getSnapshot().preferences.spellNewWords).toBe(false);
    expect(memory.getSnapshot().goals).toEqual(['1600 SAT']);

    const uiRes = (await runTool('adapt_ui', {
      card_scale: 'large',
      show_sketch: false,
      focus_mode: true,
    })) as {
      ok: boolean;
      uiAdaptations: {cardScale: string; showSketch: boolean};
    };
    expect(uiRes.ok).toBe(true);
    expect(lastAppliedScale).toBe('large');
    expect(uiRes.uiAdaptations.showSketch).toBe(false);

    const cardRes = (await runTool('render_study_card', {
      kind: 'etymology',
      title: 'Benevolent Roots',
      items: [{label: 'bene-', detail: 'well / good'}],
    })) as {ok: boolean; title: string};
    expect(cardRes.ok).toBe(true);
    expect(lastMountedTitle).toBe('Benevolent Roots');

    // Dynamic curation, group listing, and jump_to_word tools.
    const curated = (await runTool('curate_deck', {
      tiers: [3],
      limit: 6,
    })) as {deckLength: number; currentWord: {tier: number; known: boolean}};
    expect(curated.deckLength).toBe(6);
    expect(curated.currentWord.tier).toBe(3);
    expect(curated.currentWord.known).toBe(false);

    const groupsList = (await runTool('list_word_groups', {})) as {
      totalWords: number;
      groups: Array<{id: string; remaining: number}>;
    };
    expect(groupsList.totalWords).toBe(WORDS.length);
    expect(groupsList.groups.length).toBe(32);

    const jumped = (await runTool('jump_to_word', {word: 'ubiquitous'})) as {
      currentWord: {word: string};
    };
    expect(jumped.currentWord.word).toBe('ubiquitous');

    // Every tool call produced an OTel execute_tool span.
    const toolSpans = telemetry
      .getSpans()
      .filter((s) => s.attributes['gen_ai.operation.name'] === 'execute_tool');
    expect(toolSpans.length).toBe(11);
  });

  it('suppresses duplicate prompt turns when tools advance cards, and keeps prompts brief', async () => {
    const game = createHeadlessGame();
    const memory = new TutorMemoryStore(null);
    const telemetry = new VocabTelemetry({storage: null});
    let capturedTools: ReturnType<typeof createVocabTools> = [];
    let capturedInstruction = '';
    const sentTexts: string[] = [];

    const tutor = new VocabLiveTutor(
      game,
      {onStatus: () => {}, onTranscriptUpdate: () => {}},
      {
        memory,
        telemetry,
        createRunner: ({tools, instruction}) => {
          capturedTools = tools;
          capturedInstruction = instruction;
          return {
            async *runLive(params) {
              const origSendContent = params.liveRequestQueue.sendContent.bind(
                params.liveRequestQueue,
              );
              params.liveRequestQueue.sendContent = (content) => {
                const txt = content.parts?.[0]?.text;
                if (txt) sentTexts.push(txt);
                return origSendContent(content);
              };
              await new Promise<void>((res) => {
                params.abortSignal?.addEventListener('abort', () => res(), {
                  once: true,
                });
              });
            },
          };
        },
        createAudio: () => ({
          isMuted: false,
          setMuted: () => {},
          preparePlayback: () => {},
          async startMicrophone() {},
          playPcmChunk: () => {},
          interruptPlayback: () => {},
          stop: () => {},
        }),
      },
    );

    await tutor.start({apiKey: 'key-brief', enableMicrophone: false});
    await Promise.resolve();

    // System instruction enforces no spelling by default, auto-advance, brisk upbeat tone, and forbids filler.
    expect(capturedInstruction).toContain(
      'NEVER spell words out letter-by-letter',
    );
    expect(capturedInstruction).toContain('immediately call `next_card`');
    expect(capturedInstruction).toContain('NEVER say robotic filler');
    expect(capturedInstruction).toContain('brisk, upbeat, lively pace');
    expect(buildSystemInstruction(memory.getSnapshot())).toContain(
      '[Learner Memory]',
    );

    const countBeforeTool = sentTexts.length;
    const nextTool = capturedTools.find((t) => t.name === 'next_card')!;
    type ToolContext = Parameters<typeof nextTool.runAsync>[0]['toolContext'];
    await nextTool.runAsync({
      args: {},
      toolContext: undefined as unknown as ToolContext,
    });
    // Tool-driven card change must NOT inject a duplicate synthetic user turn.
    expect(sentTexts.length).toBe(countBeforeTool);

    // Manual player card switch DOES send a single brief prompt (no spelling, no "what does ... mean").
    game.stepCard(1);
    expect(sentTexts.length).toBe(countBeforeTool + 1);
    expect(sentTexts[sentTexts.length - 1]).toContain('Do NOT spell it out');
    expect(sentTexts[sentTexts.length - 1].toLowerCase()).not.toContain(
      'what does',
    );
    expect(sentTexts[sentTexts.length - 1].toLowerCase()).not.toContain(
      'ready for the next',
    );

    tutor.stop();
    const spans = telemetry.getSpans();
    expect(
      spans.some(
        (s) => s.attributes['gen_ai.operation.name'] === 'invoke_agent',
      ),
    ).toBe(true);
    expect(
      spans.some(
        (s) => s.attributes['gen_ai.operation.name'] === 'execute_tool',
      ),
    ).toBe(true);
  });

  it('ignores stale microphone resolution and failure when superseded or stopped', async () => {
    const game = createHeadlessGame();
    let micGate: Promise<void> | null = null;
    const audios: Array<{stopped: number}> = [];
    let runLiveCalls = 0;
    const statuses: TutorStatus[] = [];

    const tutor = new VocabLiveTutor(
      game,
      {
        onStatus: (s) => statuses.push(s),
        onTranscriptUpdate: () => {},
      },
      {
        createRunner: () => ({
          async *runLive(params) {
            runLiveCalls += 1;
            await new Promise<void>((res) => {
              params.abortSignal?.addEventListener('abort', () => res(), {
                once: true,
              });
            });
          },
        }),
        createAudio: () => {
          const rec = {stopped: 0};
          audios.push(rec);
          return {
            isMuted: false,
            setMuted: () => {},
            async startMicrophone() {
              if (micGate) {
                const p = micGate;
                micGate = null;
                await p;
              }
            },
            playPcmChunk: () => {},
            interruptPlayback: () => {},
            stop: () => {
              rec.stopped += 1;
            },
          };
        },
      },
    );

    let releaseFirst: (() => void) | undefined;
    micGate = new Promise<void>((res) => {
      releaseFirst = res;
    });

    const firstStart = tutor.start({apiKey: 'key-1'});
    await Promise.resolve();
    expect(tutor.currentStatus).toBe('connecting');

    const secondStart = tutor.start({apiKey: 'key-2'});
    await secondStart;
    expect(tutor.currentStatus).toBe('listening');

    releaseFirst?.();
    await firstStart;

    expect(runLiveCalls).toBe(1);
    expect(audios[0].stopped).toBeGreaterThanOrEqual(2);
    expect(audios[1].stopped).toBe(0);
    tutor.stop();
    expect(tutor.currentStatus).toBe('idle');
    expect(statuses[0]).toBe('connecting');
  });

  it('enables sliding-window compression and resumes once via resumptionHandle', async () => {
    const game = createHeadlessGame();
    const seenConfigs: unknown[] = [];
    const seenHandles: Array<string | undefined> = [];
    let attempt = 0;

    let prepareCalls = 0;
    const tutor = new VocabLiveTutor(
      game,
      {onStatus: () => {}, onTranscriptUpdate: () => {}},
      {
        createRunner: () => ({
          async *runLive(params) {
            attempt += 1;
            seenConfigs.push(params.runConfig);
            seenHandles.push(params.liveSessionResumptionHandle);
            if (attempt === 1) {
              yield {
                liveSessionResumptionUpdate: {newHandle: 'handle-abc'},
              } as never;
              return;
            }
            yield {
              outputTranscription: {text: 'Welcome back!', finished: true},
            } as never;
            await new Promise<void>((res) => {
              params.abortSignal?.addEventListener('abort', () => res(), {
                once: true,
              });
            });
          },
        }),
        createAudio: () => ({
          isMuted: false,
          setMuted: () => {},
          preparePlayback: () => {
            prepareCalls += 1;
          },
          async startMicrophone() {},
          playPcmChunk: () => {},
          interruptPlayback: () => {},
          stop: () => {},
        }),
      },
    );

    await tutor.start({apiKey: 'key-resume', enableMicrophone: false});
    await new Promise((r) => setTimeout(r, 450));

    expect(prepareCalls).toBe(1);
    expect(DEFAULT_LIVE_MODEL).toBe('gemini-3.8-live');
    expect(attempt).toBe(2);
    expect(seenHandles).toEqual([undefined, 'handle-abc']);
    expect(
      (seenConfigs[0] as {contextWindowCompression?: unknown})
        .contextWindowCompression,
    ).toEqual({
      slidingWindow: {},
    });
    expect(tutor.currentStatus).toBe('listening');
    tutor.stop();
    expect(tutor.currentStatus).toBe('idle');
  });

  it('emits strictly Gemini Live-compatible FunctionDeclaration schemas for all 26 tools', () => {
    const game = createHeadlessGame();
    const tools = createVocabTools(game);
    expect(tools.length).toBe(26);

    const violations: string[] = [];
    const walk = (node: unknown, path: string): void => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach((item, idx) => walk(item, `${path}[${idx}]`));
        return;
      }
      const obj = node as Record<string, unknown>;
      if ('anyOf' in obj || 'oneOf' in obj || 'const' in obj) {
        violations.push(`Unsupported schema keyword at ${path}`);
      }
      if ('enum' in obj) {
        if (
          obj.type !== 'STRING' ||
          !Array.isArray(obj.enum) ||
          obj.enum.some((v) => typeof v !== 'string')
        ) {
          violations.push(`Non-string enum at ${path}: ${JSON.stringify(obj)}`);
        }
      }
      for (const [k, v] of Object.entries(obj)) {
        walk(v, `${path}.${k}`);
      }
    };

    for (const tool of tools) {
      const decl = tool._getDeclaration();
      expect(decl).toBeDefined();
      walk(decl, tool.name);
    }
    expect(violations).toEqual([]);
  });
});
