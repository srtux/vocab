import {
  Gemini,
  InMemoryRunner,
  LiveRequestQueue,
  LlmAgent,
  type Event,
  type FunctionTool,
  type RunConfig,
} from '@google/adk';
import {Modality} from '@google/genai';
import type {A2UISurfaceHost} from '../a2ui_slot.ts';
import {LiveAudioEngine} from '../audio.ts';
import {
  appTelemetry,
  type ActiveSpanHandle,
  type VocabTelemetry,
} from '../telemetry/otel.ts';
import type {
  GameController,
  GameSnapshot,
  TranscriptEntry,
  TutorStatus,
} from '../types.ts';
import {
  formatMemoryForPrompt,
  TutorMemoryStore,
  type TutorMemorySnapshot,
} from './memory.ts';
import {createVocabTools} from './tools.ts';

/** Default Gemini Live model used by Polly. */
export const DEFAULT_LIVE_MODEL = 'gemini-3.8-live';

/** Supported prebuilt Gemini Live voices. */
export const ALLOWED_VOICES = [
  'Puck',
  'Kore',
  'Aoede',
  'Charon',
  'Fenrir',
] as const;

/** Union of supported Gemini Live voice names. */
export type VoiceName = (typeof ALLOWED_VOICES)[number];

const MODEL_NAME_RE = /^[a-zA-Z0-9._-]{3,100}$/;

/** Builds the dynamic system instruction incorporating persisted learner memory. */
export function buildSystemInstruction(memory?: TutorMemorySnapshot): string {
  const spellRule =
    memory?.preferences.spellNewWords === false
      ? 'Say the word clearly on its own (skip spelling unless asked).'
      : 'Say the word clearly and spell it letter-by-letter (e.g. "Plucky. P-L-U-C-K-Y.").';

  const autoAdvanceRule = memory?.preferences.autoAdvance
    ? 'After grading, immediately call `next_card` and announce the next word.'
    : 'After grading, stop and wait silently until the player speaks or says "next".';

  const memoryBlock = memory
    ? `\n\n[Learner Memory]\n${formatMemoryForPrompt(memory)}`
    : '';

  return `You are Polly, a crisp, dynamic, adaptive voice vocabulary tutor inside "Vocab Sketchbook".

Core speaking rules (STRICT):
1. Be ultra-brief. NEVER say filler like "Are you ready for the next word?", "Ready for the next one?", "What does the word X mean?", "Tell me what X means", or long greetings.
2. When presenting a new word (at session start or after moving to a new card): ${spellRule} Stop there — do not add a question or filler.
3. NEVER reveal the definition before the player tries or explicitly asks to give up.
4. If the player asks for a hint or seems stuck, call \`show_hint\` with a short nudge and speak a 1-sentence clue (or use \`render_study_card\` for roots/mnemonics if helpful).
5. When the player attempts a definition:
   - Grade generously on semantic meaning (everyday paraphrases count).
   - Immediately call \`grade_spoken_answer\` with \`correct\`, 1-line \`feedback\`, and optional \`spoken_summary\`.
   - Give ultra-brief spoken feedback (e.g. "Right, +125." or "Means brave — like a plucky underdog.").
   - ${autoAdvanceRule}
6. Never repeat a word prompt you already spoke unless the player asks you to repeat it.
7. Be dynamic and adaptive:
   - Whenever the player states a preference, goal, or learning style (e.g. skip spelling, auto-advance, slower/faster pace, focus on roots, target score), call \`save_memory\` so you remember it across sessions.
   - Whenever the player asks to change the UI (bigger text, compact layout, hide sketches, focus mode, high-contrast/calm/warm palette, reset layout), call \`adapt_ui\` immediately.
   - Whenever the player asks for word roots, confusable word comparisons, a memory hook, or a mini study plan, call \`render_study_card\` to display a rich visual card on screen.
   - You also control every quiz action (\`next_card\`, \`prev_card\`, \`mark_known\`, \`toggle_bookmark\`, \`reveal_choices\`, \`choose_option\`, \`shuffle_deck\`, \`resketch_drawing\`, \`set_mode\`, \`set_tier\`, \`set_group\`, \`set_theme\`, \`set_sound\`, \`start_new_run\`, \`filter_word_bank\`, \`get_game_state\`, \`recall_memory\`, \`forget_memory\`).${memoryBlock}`;
}

const MAX_OUTER_RESUMES = 2;
const OUTER_RESUME_DELAY_MS = 350;

function waitWithAbort(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal.addEventListener('abort', onAbort, {once: true});
  });
}

/** Minimal ADK runner interface for live streaming (mockable in unit tests). */
export interface LiveRunnerLike {
  runLive(params: {
    userId: string;
    sessionId: string;
    liveRequestQueue: LiveRequestQueue;
    runConfig?: RunConfig;
    abortSignal?: AbortSignal;
    liveSessionResumptionHandle?: string;
  }): AsyncGenerator<Event, void, undefined>;
}

/** Minimal bidirectional audio interface (mockable in unit tests). */
export interface LiveAudioLike {
  readonly isMuted: boolean;
  setMuted(muted: boolean): void;
  preparePlayback?(sampleRate?: number): void;
  startMicrophone(): Promise<void>;
  playPcmChunk(base64Data: string, mimeType?: string): void;
  interruptPlayback(): void;
  stop(): void;
}

/** Configuration passed when starting a live voice tutoring session. */
export interface TutorStartConfig {
  apiKey: string;
  model?: string;
  voiceName?: VoiceName;
  enableMicrophone?: boolean;
}

/** UI callbacks invoked by `VocabLiveTutor`. */
export interface TutorCallbacks {
  onStatus: (status: TutorStatus, detail?: string) => void;
  onTranscriptUpdate: (entries: readonly TranscriptEntry[]) => void;
}

/** Optional dependency overrides for testing and app wiring. */
export interface TutorDependencies {
  createRunner?: (params: {
    apiKey: string;
    model: string;
    tools: FunctionTool[];
    instruction: string;
  }) => LiveRunnerLike;
  createAudio?: (opts: {
    onPcmChunk: (base64Pcm16k: string) => void;
    onSpeakingChange: (speaking: boolean) => void;
  }) => LiveAudioLike;
  memory?: TutorMemoryStore;
  uiHost?: A2UISurfaceHost;
  telemetry?: VocabTelemetry;
}

function formatCardContext(snap: GameSnapshot): string {
  const w = snap.currentWord;
  if (!w) {
    const status = snap.setComplete
      ? 'Set complete!'
      : snap.tierAllKnown
        ? 'All words in this level are known.'
        : 'No active card.';
    return `[Game Update] Mode: ${snap.mode}, Tier: ${snap.tier}, Group: ${snap.groupName}, ${status} Score: ${snap.score}, Streak: ${snap.streak}.`;
  }
  return [
    `[Game Update] Mode: ${snap.mode} | Tier: ${snap.tier} | Group: ${snap.groupName} | Card ${snap.cardPosition}/${snap.deckLength} | Stage: ${snap.stage}${w.isRetry ? ' | RETRY (missed earlier in this set)' : ''}`,
    `Current word: "${w.word}" (${w.partOfSpeech}, Tier ${w.tier} ${w.tierName}, Group: ${w.groupName})`,
    `Reference definition (hidden from player until graded): ${w.definition}`,
    `Reference example: ${w.example}`,
    w.sketchCaption ? `Sketch shown to player: ${w.sketchCaption}` : '',
    `Score: ${snap.score}, Streak: ${snap.streak}, High Score: ${snap.highScore}, Bookmarked: ${w.bookmarked}, Known: ${w.known}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function formatBriefWordDirective(
  word: string,
  spellNewWords: boolean,
): string {
  return spellNewWords
    ? `Say "${word}" and spell it aloud letter-by-letter. No greeting or filler.`
    : `Say "${word}" aloud. No greeting or filler.`;
}

/**
 * Orchestrates an `@google/adk` (`LlmAgent` + `InMemoryRunner.runLive`) bidirectional
 * voice tutoring session connected directly from the browser using the user's API key.
 */
export class VocabLiveTutor {
  private readonly game: GameController;
  private readonly callbacks: TutorCallbacks;
  private readonly deps: TutorDependencies;
  private readonly memory: TutorMemoryStore;
  private readonly telemetry: VocabTelemetry;

  private status: TutorStatus = 'idle';
  private queue: LiveRequestQueue | null = null;
  private audio: LiveAudioLike | null = null;
  private abortController: AbortController | null = null;
  private unsubscribeCard: (() => void) | null = null;
  private lastNotifiedCardKey = '';
  private activeToolDepth = 0;
  private resumptionHandle: string | undefined;
  private transcript: TranscriptEntry[] = [];
  private seq = 0;
  private activeModel = DEFAULT_LIVE_MODEL;
  private sessionSpan: ActiveSpanHandle | null = null;
  private llmTurnSpan: ActiveSpanHandle | null = null;
  private llmTurnOutputChunks: string[] = [];

  constructor(
    game: GameController,
    callbacks: TutorCallbacks,
    deps: TutorDependencies = {},
  ) {
    this.game = game;
    this.callbacks = callbacks;
    this.deps = deps;
    this.memory = deps.memory ?? new TutorMemoryStore();
    this.telemetry = deps.telemetry ?? appTelemetry;
  }

  get currentStatus(): TutorStatus {
    return this.status;
  }

  get isActive(): boolean {
    return this.status !== 'idle' && this.status !== 'error';
  }

  get isMuted(): boolean {
    return this.audio?.isMuted ?? false;
  }

  private setStatus(status: TutorStatus, detail?: string): void {
    this.status = status;
    this.callbacks.onStatus(status, detail);
  }

  private pushEntry(
    role: TranscriptEntry['role'],
    text: string,
    final = true,
  ): void {
    const clean = text.trim();
    if (!clean) return;
    // Update the last non-final entry of the same role when streaming partials.
    const last = this.transcript[this.transcript.length - 1];
    if (last && last.role === role && !last.final) {
      if (final) {
        last.text = clean;
        last.final = true;
      } else {
        last.text = (last.text + ' ' + clean).replace(/\s+/g, ' ').trim();
      }
    } else {
      this.transcript.push({
        id: `t_${++this.seq}`,
        role,
        text: clean,
        final,
      });
      if (this.transcript.length > 60) {
        this.transcript.splice(0, this.transcript.length - 60);
      }
    }
    this.callbacks.onTranscriptUpdate(this.transcript);
  }

  clearTranscript(): void {
    this.transcript = [];
    this.callbacks.onTranscriptUpdate(this.transcript);
  }

  private beginLlmTurn(inputPreview?: string): void {
    if (this.llmTurnSpan) return;
    const parent = this.sessionSpan
      ? {traceId: this.sessionSpan.traceId, spanId: this.sessionSpan.spanId}
      : undefined;
    this.llmTurnOutputChunks = [];
    this.llmTurnSpan = this.telemetry.startSpan(
      `call_llm ${this.activeModel}`,
      {
        'gen_ai.operation.name': 'call_llm',
        'gen_ai.system': 'gemini',
        'gen_ai.provider.name': 'google',
        'gen_ai.request.model': this.activeModel,
        ...(inputPreview ? {'gen_ai.input.messages': inputPreview} : {}),
      },
      {parent, kind: 3},
    );
  }

  private finishLlmTurn(ok = true, message?: string): void {
    if (!this.llmTurnSpan) return;
    if (this.llmTurnOutputChunks.length > 0) {
      this.llmTurnSpan.setAttribute(
        'gen_ai.output.messages',
        this.llmTurnOutputChunks.join(' ').trim(),
      );
    }
    this.llmTurnSpan.end({ok, message});
    this.llmTurnSpan = null;
    this.llmTurnOutputChunks = [];
  }

  async start(config: TutorStartConfig): Promise<void> {
    const apiKey = config.apiKey.trim();
    if (!apiKey) {
      throw new Error('Please enter your Gemini API key first.');
    }
    const model = (config.model || DEFAULT_LIVE_MODEL).trim();
    if (!MODEL_NAME_RE.test(model)) {
      throw new Error('Invalid Gemini model name.');
    }
    const voiceName: VoiceName = ALLOWED_VOICES.includes(
      config.voiceName as VoiceName,
    )
      ? (config.voiceName as VoiceName)
      : 'Puck';

    this.stop();
    this.activeModel = model;
    this.setStatus('connecting');

    const sessionId = `vocab_live_${Date.now()}`;
    this.telemetry.setConversationId(sessionId);
    const initialSnap = this.game.getSnapshot();
    const memorySnap = this.memory.getSnapshot();
    const instruction = buildSystemInstruction(memorySnap);

    this.sessionSpan = this.telemetry.startSpan(
      'invoke_agent polly_vocab_tutor',
      {
        'gen_ai.operation.name': 'invoke_agent',
        'gen_ai.conversation.id': sessionId,
        'gen_ai.session.id': sessionId,
        'gen_ai.agent.name': 'polly_vocab_tutor',
        'gen_ai.request.model': model,
        'gen_ai.system': 'gemini',
        'gen_ai.provider.name': 'google',
        'app.voice.name': voiceName,
        'app.quiz.mode': initialSnap.mode,
        'app.quiz.tier': initialSnap.tier,
        'app.quiz.group': initialSnap.group,
      },
    );
    this.telemetry.log(
      'INFO',
      'agent.session.start',
      'Starting live voice session',
      {
        'gen_ai.request.model': model,
        'app.voice.name': voiceName,
        'app.memory.notes_count': memorySnap.notes.length,
        'app.memory.goals_count': memorySnap.goals.length,
      },
    );

    const tools = createVocabTools(
      this.game,
      (label) => this.pushEntry('tool', label, true),
      {
        memory: this.memory,
        uiHost: this.deps.uiHost,
        telemetry: this.telemetry,
        onToolWrap: (_name, _args, fn) => {
          this.activeToolDepth += 1;
          try {
            return fn();
          } finally {
            this.activeToolDepth -= 1;
            this.lastNotifiedCardKey = this.cardKey(this.game.getSnapshot());
          }
        },
      },
    );

    const runner: LiveRunnerLike = this.deps.createRunner
      ? this.deps.createRunner({
          apiKey,
          model,
          tools,
          instruction,
        })
      : new InMemoryRunner({
          appName: 'vocab_sketchbook_250',
          agent: new LlmAgent({
            name: 'vocab_tutor',
            description:
              'Interactive voice vocabulary tutor that controls Vocab Sketchbook.',
            model: new Gemini({model, apiKey, vertexai: false}),
            instruction,
            tools,
          }),
        });

    const queue = new LiveRequestQueue();
    const abortController = new AbortController();
    this.queue = queue;
    this.abortController = abortController;

    // True while this start() call still owns the tutor: false once stop() or a newer start() ran.
    const isCurrent = (): boolean =>
      !abortController.signal.aborted &&
      this.abortController === abortController;

    const audioOptions = {
      onPcmChunk: (b64: string) => {
        if (isCurrent()) this.sendAudioChunk(b64);
      },
      onSpeakingChange: (speaking: boolean) => {
        if (!isCurrent() || !this.isActive) return;
        if (speaking) this.setStatus('speaking');
        else this.setStatus(audio.isMuted ? 'muted' : 'listening');
      },
    };
    const audio: LiveAudioLike = this.deps.createAudio
      ? this.deps.createAudio(audioOptions)
      : new LiveAudioEngine(audioOptions);
    this.audio = audio;

    // Unlock audio playback synchronously inside the user's click gesture before awaiting mic/network.
    audio.preparePlayback?.(24000);

    if (config.enableMicrophone !== false) {
      try {
        await audio.startMicrophone();
      } catch (err) {
        if (!isCurrent()) {
          audio.stop();
          return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        this.telemetry.log('ERROR', 'agent.microphone.error', msg);
        this.stop();
        this.setStatus('error', msg);
        throw err;
      }
      if (!isCurrent()) {
        audio.stop();
        return;
      }
    }

    // Sync manual player card changes (tool-triggered changes are suppressed via activeToolDepth
    // so the Live model never receives both a FunctionResponse and a duplicate user turn).
    this.lastNotifiedCardKey = this.cardKey(this.game.getSnapshot());
    this.unsubscribeCard = this.game.onCardChange((snap) => {
      const key = this.cardKey(snap);
      if (key === this.lastNotifiedCardKey) return;
      this.lastNotifiedCardKey = key;
      if (this.activeToolDepth > 0) return;
      if (snap.mode !== 'bank' && snap.currentWord) {
        const spell = this.memory.getSnapshot().preferences.spellNewWords;
        this.telemetry.log(
          'INFO',
          'agent.card.manual_switch',
          `Player switched to "${snap.currentWord.word}"`,
          {
            'app.word': snap.currentWord.word,
            'app.word_id': snap.currentWord.id,
          },
        );
        this.sendText(
          `${formatCardContext(snap)}\n${formatBriefWordDirective(snap.currentWord.word, spell)}`,
        );
      }
    });

    const runConfig: RunConfig = {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {voiceName},
        },
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      contextWindowCompression: {
        slidingWindow: {},
      },
    };

    this.setStatus(audio.isMuted ? 'muted' : 'listening');
    this.pushEntry('system', 'Polly is connected. Speak or type below!', true);

    // Kick off the tutor with the current word (brief, no filler).
    const startSnap = this.game.getSnapshot();
    const initialWord = startSnap.currentWord?.word;
    const spell = this.memory.getSnapshot().preferences.spellNewWords;
    this.sendText(
      initialWord
        ? `${formatCardContext(startSnap)}\n${formatBriefWordDirective(initialWord, spell)}`
        : `${formatCardContext(startSnap)}\nNo active card. Ask briefly what group or level to start.`,
    );

    void this.consumeEvents(
      runner,
      sessionId,
      queue,
      runConfig,
      abortController,
    );
  }

  private cardKey(snap: GameSnapshot): string {
    return `${snap.currentWord?.id ?? 'none'}:${snap.setComplete}:${snap.tierAllKnown}`;
  }

  private sendAudioChunk(base64Pcm16k: string): void {
    if (!this.queue) return;
    try {
      this.queue.sendRealtime({
        mimeType: 'audio/pcm;rate=16000',
        data: base64Pcm16k,
      });
    } catch {
      // Queue already closed during teardown.
    }
  }

  /** Sends a text turn into the active live ADK session (useful when mic is muted/unavailable). */
  sendText(text: string): void {
    const clean = text.trim();
    if (!clean || !this.queue) return;
    try {
      this.beginLlmTurn(clean);
      this.queue.sendContent({
        role: 'user',
        parts: [{text: clean}],
      });
    } catch {
      // Queue already closed.
    }
  }

  sendUserMessage(text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.audio?.preparePlayback?.(24000);
    this.telemetry.log('INFO', 'agent.user.message', clean, {
      'app.input.modality': 'text',
    });
    this.pushEntry('user', clean, true);
    this.sendText(clean);
  }

  toggleMute(): boolean {
    if (!this.audio || !this.isActive) return false;
    const next = !this.audio.isMuted;
    this.audio.setMuted(next);
    this.telemetry.log(
      'INFO',
      'agent.microphone.mute_toggled',
      next ? 'Muted' : 'Unmuted',
      {
        'app.microphone.muted': next,
      },
    );
    if (this.status !== 'speaking') {
      this.setStatus(next ? 'muted' : 'listening');
    }
    return next;
  }

  private async consumeEvents(
    runner: LiveRunnerLike,
    sessionId: string,
    initialQueue: LiveRequestQueue,
    runConfig: RunConfig,
    abortController: AbortController,
  ): Promise<void> {
    const signal = abortController.signal;
    let activeQueue = initialQueue;
    let resumeAttempts = 0;

    while (!signal.aborted && this.abortController === abortController) {
      let streamError: unknown = null;
      try {
        const stream = runner.runLive({
          userId: 'player',
          sessionId,
          liveRequestQueue: activeQueue,
          runConfig,
          abortSignal: signal,
          liveSessionResumptionHandle: this.resumptionHandle,
        });

        for await (const event of stream) {
          if (signal.aborted || this.abortController !== abortController) {
            return;
          }
          this.handleEvent(event);
        }
      } catch (err) {
        streamError = err;
      }

      if (
        signal.aborted ||
        this.abortController !== abortController ||
        this.queue !== activeQueue
      ) {
        return;
      }

      const canResume =
        Boolean(this.resumptionHandle) && resumeAttempts < MAX_OUTER_RESUMES;
      if (canResume) {
        resumeAttempts += 1;
        this.telemetry.log(
          'WARN',
          'agent.session.resume',
          `Reconnecting live session (attempt ${resumeAttempts})`,
          {'app.resume.attempt': resumeAttempts},
        );
        this.pushEntry('system', 'Reconnecting...', true);
        this.setStatus('connecting', 'Reconnecting...');
        try {
          activeQueue.close();
        } catch {
          // Ignore already-closed queue before opening a replacement.
        }
        const okToContinue = await waitWithAbort(OUTER_RESUME_DELAY_MS, signal);
        if (!okToContinue || this.abortController !== abortController) return;

        activeQueue = new LiveRequestQueue();
        this.queue = activeQueue;
        const audio = this.audio;
        this.setStatus(audio?.isMuted ? 'muted' : 'listening');
        continue;
      }

      if (streamError !== null) {
        const msg =
          streamError instanceof Error
            ? streamError.message
            : String(streamError);
        this.telemetry.log('ERROR', 'agent.session.error', msg);
        this.pushEntry('system', `Connection error: ${msg}`, true);
        this.cleanupRuntime(false, msg);
        this.setStatus('error', msg);
      } else {
        this.telemetry.log('INFO', 'agent.session.ended', 'Session ended.');
        this.pushEntry('system', 'Session ended.', true);
        this.cleanupRuntime(true);
        this.setStatus('idle');
      }
      return;
    }
  }

  private handleEvent(event: Event): void {
    if (event.liveSessionResumptionUpdate?.newHandle) {
      this.resumptionHandle = event.liveSessionResumptionUpdate.newHandle;
    }

    if (event.interrupted) {
      this.audio?.interruptPlayback();
      this.telemetry.log(
        'INFO',
        'agent.turn.interrupted',
        'Model speech interrupted by user',
      );
      this.finishLlmTurn(true, 'interrupted');
    }

    if (event.errorMessage) {
      this.telemetry.log('ERROR', 'agent.model.error', event.errorMessage);
      this.pushEntry('system', `Model error: ${event.errorMessage}`, true);
    }

    if (event.inputTranscription?.text) {
      const finished = Boolean(
        event.inputTranscription.finished || !event.partial,
      );
      this.pushEntry('user', event.inputTranscription.text, finished);
      if (finished) {
        this.telemetry.log(
          'INFO',
          'agent.user.transcript',
          event.inputTranscription.text,
          {
            'app.input.modality': 'audio',
          },
        );
        this.beginLlmTurn(event.inputTranscription.text);
      }
    }

    if (event.outputTranscription?.text) {
      this.beginLlmTurn();
      const finished = Boolean(
        event.outputTranscription.finished || !event.partial,
      );
      this.pushEntry('tutor', event.outputTranscription.text, finished);
      if (finished) {
        this.llmTurnOutputChunks.push(event.outputTranscription.text);
        this.telemetry.log(
          'INFO',
          'agent.tutor.transcript',
          event.outputTranscription.text,
        );
      }
    }

    if (event.usageMetadata && this.llmTurnSpan) {
      const u = event.usageMetadata;
      this.llmTurnSpan.setAttributes({
        'gen_ai.usage.input_tokens': u.promptTokenCount,
        'gen_ai.usage.output_tokens': u.candidatesTokenCount,
        'gen_ai.usage.total_tokens': u.totalTokenCount,
      });
    }

    if (event.content?.parts) {
      for (const part of event.content.parts) {
        if (
          part.inlineData?.data &&
          part.inlineData.mimeType?.startsWith('audio/pcm')
        ) {
          this.beginLlmTurn();
          this.audio?.playPcmChunk(
            part.inlineData.data,
            part.inlineData.mimeType,
          );
        } else if (
          part.text &&
          !part.thought &&
          !event.outputTranscription?.text
        ) {
          this.beginLlmTurn();
          const finished = !event.partial;
          this.pushEntry('tutor', part.text, finished);
          if (finished) {
            this.llmTurnOutputChunks.push(part.text);
          }
        }
      }
    }

    if (event.turnComplete) {
      this.finishLlmTurn(true);
    }
  }

  private cleanupRuntime(ok = true, message?: string): void {
    this.finishLlmTurn(ok, message);
    if (this.sessionSpan) {
      this.sessionSpan.end({ok, message});
      this.sessionSpan = null;
    }
    this.unsubscribeCard?.();
    this.unsubscribeCard = null;
    try {
      this.queue?.close();
    } catch {
      // Ignore already-closed queue.
    }
    this.queue = null;
    this.audio?.stop();
    this.audio = null;
    this.abortController = null;
  }

  stop(): void {
    const wasActive =
      this.abortController !== null || this.sessionSpan !== null;
    this.abortController?.abort();
    this.cleanupRuntime(true);
    if (wasActive) {
      this.telemetry.log(
        'INFO',
        'agent.session.stop',
        'Live voice session stopped',
      );
    }
    this.resumptionHandle = undefined;
    if (this.status !== 'idle') {
      this.setStatus('idle');
    }
  }
}
