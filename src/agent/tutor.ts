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
import {LiveAudioEngine} from '../audio.ts';
import type {
  GameController,
  GameSnapshot,
  TranscriptEntry,
  TutorStatus,
} from '../types.ts';
import {createVocabTools} from './tools.ts';

export const DEFAULT_LIVE_MODEL = 'gemini-3.8-live';
export const ALLOWED_VOICES = [
  'Puck',
  'Kore',
  'Aoede',
  'Charon',
  'Fenrir',
] as const;
export type VoiceName = (typeof ALLOWED_VOICES)[number];

const MODEL_NAME_RE = /^[a-zA-Z0-9._-]{3,100}$/;

const SYSTEM_INSTRUCTION = `You are Polly, a warm, upbeat, concise voice vocabulary tutor inside "Vocab Sketchbook".

Your job:
1. Quiz the player aloud on the active vocabulary word. Keep each turn short (1–3 crisp spoken sentences) so voice conversation feels snappy and natural.
2. NEVER reveal the full definition before the player tries to answer or explicitly asks to give up.
3. When a new card appears (or when the session starts), greet briefly and ask what the current word means (you can mention the part of speech or sketch clue if helpful).
4. If the player asks for a hint or seems stuck, call \`show_hint\` with a concise nudge and speak an encouraging hint or a fresh example sentence that does NOT directly define the word.
5. When the player attempts to define the word:
   - Evaluate semantic correctness generously: everyday paraphrases that capture the real meaning count as correct!
   - Immediately call \`grade_spoken_answer\` with \`correct\`, concise \`feedback\`, and optional \`spoken_summary\`.
   - Tell the player clearly whether they got it right or not, share the crisp meaning and a quick vivid example if they missed it, and ask if they're ready for the next word (or call \`next_card\` right away if they say "next").
6. You control the ENTIRE game UI by voice! Whenever the player asks to change mode, tier, word group (\`set_group\`), theme (light/dark), sound effects, reveal 4 choices, pick choice 1–4, go next/previous, shuffle, re-sketch, bookmark/save for review, mark a word as already known (\`mark_known\`), start a new run, or search the word list, call the matching tool immediately and confirm briefly.
7. Always call \`get_game_state\` if you are ever unsure what word or mode is currently on screen.`;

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

export interface LiveAudioLike {
  readonly isMuted: boolean;
  setMuted(muted: boolean): void;
  preparePlayback?(sampleRate?: number): void;
  startMicrophone(): Promise<void>;
  playPcmChunk(base64Data: string, mimeType?: string): void;
  interruptPlayback(): void;
  stop(): void;
}

export interface TutorStartConfig {
  apiKey: string;
  model?: string;
  voiceName?: VoiceName;
  enableMicrophone?: boolean;
}

export interface TutorCallbacks {
  onStatus: (status: TutorStatus, detail?: string) => void;
  onTranscriptUpdate: (entries: readonly TranscriptEntry[]) => void;
}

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

/**
 * Orchestrates an `@google/adk` (`LlmAgent` + `InMemoryRunner.runLive`) bidirectional
 * voice tutoring session connected directly from the browser using the user's API key.
 */
export class VocabLiveTutor {
  private readonly game: GameController;
  private readonly callbacks: TutorCallbacks;
  private readonly deps: TutorDependencies;

  private status: TutorStatus = 'idle';
  private queue: LiveRequestQueue | null = null;
  private audio: LiveAudioLike | null = null;
  private abortController: AbortController | null = null;
  private unsubscribeCard: (() => void) | null = null;
  private lastNotifiedCardKey = '';
  private resumptionHandle: string | undefined;
  private transcript: TranscriptEntry[] = [];
  private seq = 0;

  constructor(
    game: GameController,
    callbacks: TutorCallbacks,
    deps: TutorDependencies = {},
  ) {
    this.game = game;
    this.callbacks = callbacks;
    this.deps = deps;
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
    this.setStatus('connecting');

    const tools = createVocabTools(this.game, (label) =>
      this.pushEntry('tool', label, true),
    );
    const runner: LiveRunnerLike = this.deps.createRunner
      ? this.deps.createRunner({
          apiKey,
          model,
          tools,
          instruction: SYSTEM_INSTRUCTION,
        })
      : new InMemoryRunner({
          appName: 'vocab_sketchbook_250',
          agent: new LlmAgent({
            name: 'vocab_tutor',
            description:
              'Interactive voice vocabulary tutor that controls Vocab Sketchbook.',
            model: new Gemini({model, apiKey, vertexai: false}),
            instruction: SYSTEM_INSTRUCTION,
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
          // Stopped or superseded while the mic prompt was open: the failure belongs to a dead
          // session, so release its audio and leave the current tutor state untouched.
          audio.stop();
          return;
        }
        this.stop();
        const msg = err instanceof Error ? err.message : String(err);
        this.setStatus('error', msg);
        throw err;
      }
      if (!isCurrent()) {
        // stop() or a newer start() ran while awaiting the microphone. Release this session's
        // audio (and any stream it acquired late) without touching status, queue or subscriptions.
        audio.stop();
        return;
      }
    }

    // Ensure the player is on the AI mode or any playable view and sync card changes.
    this.lastNotifiedCardKey = this.cardKey(this.game.getSnapshot());
    this.unsubscribeCard = this.game.onCardChange((snap) => {
      const key = this.cardKey(snap);
      if (key === this.lastNotifiedCardKey) return;
      this.lastNotifiedCardKey = key;
      if (snap.mode !== 'bank' && snap.currentWord) {
        this.sendText(
          `${formatCardContext(snap)}\nThe player switched to this card. Briefly ask what "${snap.currentWord.word}" means.`,
        );
      }
    });

    const sessionId = `vocab_live_${Date.now()}`;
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

    // Kick off the tutor with the current card context.
    const initialSnap = this.game.getSnapshot();
    const initialWord = initialSnap.currentWord?.word;
    this.sendText(
      initialWord
        ? `${formatCardContext(initialSnap)}\nGreet the player briefly and ask them what "${initialWord}" means.`
        : `${formatCardContext(initialSnap)}\nGreet the player briefly and ask how they'd like to practice.`,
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
    return `${snap.mode}:${snap.tier}:${snap.group}:${snap.currentWord?.id ?? 'none'}`;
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
    this.pushEntry('user', clean, true);
    this.sendText(clean);
  }

  toggleMute(): boolean {
    if (!this.audio || !this.isActive) return false;
    const next = !this.audio.isMuted;
    this.audio.setMuted(next);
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
          if (signal.aborted || this.abortController !== abortController)
            return;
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
        this.pushEntry('system', `Connection error: ${msg}`, true);
        this.cleanupRuntime();
        this.setStatus('error', msg);
      } else {
        this.pushEntry('system', 'Session ended.', true);
        this.cleanupRuntime();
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
    }

    if (event.errorMessage) {
      this.pushEntry('system', `Model error: ${event.errorMessage}`, true);
    }

    if (event.inputTranscription?.text) {
      this.pushEntry(
        'user',
        event.inputTranscription.text,
        Boolean(event.inputTranscription.finished || !event.partial),
      );
    }

    if (event.outputTranscription?.text) {
      this.pushEntry(
        'tutor',
        event.outputTranscription.text,
        Boolean(event.outputTranscription.finished || !event.partial),
      );
    }

    if (event.content?.parts) {
      for (const part of event.content.parts) {
        if (
          part.inlineData?.data &&
          part.inlineData.mimeType?.startsWith('audio/pcm')
        ) {
          this.audio?.playPcmChunk(
            part.inlineData.data,
            part.inlineData.mimeType,
          );
        } else if (
          part.text &&
          !part.thought &&
          !event.outputTranscription?.text
        ) {
          this.pushEntry('tutor', part.text, !event.partial);
        }
      }
    }
  }

  private cleanupRuntime(): void {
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
    this.abortController?.abort();
    this.cleanupRuntime();
    this.resumptionHandle = undefined;
    if (this.status !== 'idle') {
      this.setStatus('idle');
    }
  }
}
