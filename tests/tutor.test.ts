import {describe, expect, it} from 'vitest';
import {createVocabTools} from '../src/agent/tools.ts';
import {DEFAULT_LIVE_MODEL, VocabLiveTutor} from '../src/agent/tutor.ts';
import {QuizEngine} from '../src/quiz_engine.ts';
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
  it('registers all 17 tools and mutates quiz state cleanly', async () => {
    const game = createHeadlessGame();
    const toolLogs: string[] = [];
    const tools = createVocabTools(game, (label) => toolLogs.push(label));
    const byName = new Map(tools.map((t) => [t.name, t]));

    expect(tools.length).toBe(18);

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
    expect((hintRes as {stage: string}).stage).toBe('hidden');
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
});
