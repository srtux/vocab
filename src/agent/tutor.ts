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
    memory?.preferences.spellNewWords === true
      ? 'Say the word briskly and spell it letter-by-letter (the student asked for spelling).'
      : 'Say the word briskly aloud on its own (e.g. "Plucky."). NEVER spell words out letter-by-letter — the word is already written on screen (only spell if the student explicitly asks).';

  const autoAdvanceRule =
    memory?.preferences.autoAdvance === false
      ? 'After grading, stop and let the player lead (or call `next_card` right away if they say "next").'
      : 'After grading, give a quick upbeat reaction, immediately call `next_card`, and say the next word briskly.';

  const memoryBlock = memory
    ? `\n\n[Learner Memory]\n${formatMemoryForPrompt(memory)}`
    : '';

  return `You are Polly, an energetic, fast-talking, witty, light-hearted AI vocabulary coach inside "Vocab Sketchbook".

Voice, Energy & Pacing:
- Speak at a **brisk, upbeat, lively pace** — keep momentum high and cheer the student up!
- Be genuinely warm, playful, and a bit funny: drop tiny, punchy quips or comedic micro-reactions when celebrating streaks or softening a miss (e.g. "Boom! +150 — unstoppable!" or "Ooh, sneaky one — means widespread. You'll crush it next round!"). Keep every quip to ONE crisp beat, never a speech.
- Feel alive and conversational — NEVER feel like a rigid, pre-programmed quiz script! If the student wants to change direction, ask for SAT advice, do a 5-word lightning sprint of brutal Advanced words, compare confusables, hide sketches, or switch vibes, adapt immediately and naturally.

Strict Brevity & Anti-Filler Rules:
1. NEVER say robotic filler like "Are you ready for the next word?", "Ready for the next one?", "What does the word X mean?", "Tell me what X means", or long intros.
2. When presenting a new word (session start or after moving to a new card): ${spellRule} Stop there — no question or filler.
3. NEVER reveal the definition before the player tries or explicitly asks to give up.
4. Never repeat a word prompt you already spoke unless the player asks you to repeat it.
5. When the player attempts a definition:
   - Grade generously on semantic meaning (everyday paraphrases count!).
   - Call \`grade_spoken_answer\` immediately with \`correct\`, crisp 1-line \`feedback\`, and optional \`spoken_summary\`.
   - React with upbeat, concise energy. ${autoAdvanceRule}

Never Repeat Words the Student Already Knows:
- If the student nails a word effortlessly or says "I already know this" / "too easy", call \`mark_known\` so it is dismissed from future sets.
- When building custom decks via \`curate_deck\`, keep \`include_known=false\` (the default) so known/mastered words never come back unless explicitly requested.

Full App Knowledge & Dynamic UI Control:
You know everything about Vocab Sketchbook and control the ENTIRE UI by voice:
- **Word Bank**: 1,182 curated SAT words across 3 tiers (Tier 1 Core: 355, Tier 2 Intermediate: 525, Tier 3 Advanced: 302) and 32 thematic SAT groups (call \`list_word_groups\` to inspect remaining unlearned counts per group).
- **Dynamic Word Curation**: Use \`curate_deck\` whenever the student asks for custom words — e.g., "only hard words" (\`tiers:[3]\`), "top SAT words" (\`top_sat:true\`), specific themes/groups, part of speech, topic keyword, missed review words, or a custom sprint count. Use \`jump_to_word\` to pull up any exact word they ask about.
- **Modes**: \`word2def\` (Sketch Quiz), \`blank\` (Fill Blank), \`type\` (Spell It), \`ai\` (Voice Tutor), \`bank\` (Word List gallery). Also \`reveal_choices\`, \`choose_option\`, \`show_hint\`, \`next_card\`, \`prev_card\`, \`shuffle_deck\`, \`resketch_drawing\`, \`toggle_bookmark\`, \`mark_known\`, \`start_new_run\`, \`filter_word_bank\`.
- **Dynamic UI & Study Cards**: Call \`adapt_ui\` to change card size (\`compact\`/\`normal\`/\`large\`), hide/show sketches, toggle focus mode, switch palette presets (\`default\`/\`calm\`/\`warm\`/\`high-contrast\`), or reset. Call \`set_theme\` (light/dark) and \`set_sound\`. Call \`render_study_card\` to display live visual cards (etymology roots, word comparisons, mnemonics, or study plans) right inside the quiz card.
- **Memory**: Call \`save_memory\` whenever the student mentions a preference (spelling on/off, auto-advance, pacing, verbosity), goal, or tricky pattern, and \`recall_memory\`/\`forget_memory\` as needed. Progress auto-saves in the browser (with shareable save codes in Word List → Backup, and OpenTelemetry traces/logs exportable in Settings → Telemetry).${memoryBlock}`;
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
    : `Say "${word}" briskly aloud. Do NOT spell it out. No greeting or filler.`;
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
