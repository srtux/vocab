import {createA2UISurfaceHost} from './a2ui_slot.ts';
import {TutorMemoryStore} from './agent/memory.ts';
import {
  ALLOWED_VOICES,
  DEFAULT_LIVE_MODEL,
  VocabLiveTutor,
  type TutorDependencies,
  type VoiceName,
} from './agent/tutor.ts';
import {makeEl, requireEl} from './dom.ts';
import {createGameController} from './game.ts';
import './styles.css';
import {appTelemetry} from './telemetry/otel.ts';
import type {TranscriptEntry, TutorStatus} from './types.ts';
import {initMenus} from './ui/menus.ts';

const SESSION_KEY_STORAGE = 'vocab_sketchbook_gemini_key_session';

function readSessionApiKey(): string {
  try {
    return sessionStorage.getItem(SESSION_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

function writeSessionApiKey(key: string): void {
  try {
    if (key) sessionStorage.setItem(SESSION_KEY_STORAGE, key);
    else sessionStorage.removeItem(SESSION_KEY_STORAGE);
  } catch {
    // Ignore storage errors in sandboxed contexts.
  }
}

const TUTOR_STATUSES: readonly TutorStatus[] = [
  'idle',
  'connecting',
  'listening',
  'speaking',
  'muted',
  'error',
];

function statusLabel(
  status: TutorStatus,
  hasKey: boolean,
  detail?: string,
): string {
  if (detail) return detail;
  switch (status) {
    case 'idle':
      return hasKey
        ? 'Press Start and say what the word means.'
        : 'Add your Gemini API key to begin.';
    case 'connecting':
      return 'Connecting...';
    case 'listening':
      return 'Listening — go ahead!';
    case 'speaking':
      return 'Polly is talking (you can interrupt).';
    case 'muted':
      return 'Your mic is muted. Unmute or type below.';
    case 'error':
      return 'Something went wrong. Please try again.';
  }
}

function renderTranscript(
  container: HTMLElement,
  entries: readonly TranscriptEntry[],
): void {
  if (!entries.length) {
    container.replaceChildren(
      makeEl('div', {
        className: 'ai-msg ai-msg-system font-hand',
        text: 'Try saying "It means plentiful", "Hide the sketch", "Show word roots", or "Next".',
      }),
    );
    return;
  }

  container.replaceChildren(
    ...entries.map((entry) => {
      const cls =
        entry.role === 'user'
          ? 'ai-msg ai-msg-user'
          : entry.role === 'tutor'
            ? 'ai-msg ai-msg-tutor'
            : entry.role === 'tool'
              ? 'ai-msg ai-msg-tool font-hand'
              : 'ai-msg ai-msg-system font-hand';
      // Bubbles are told apart by side and color; the speaker name is kept for screen readers.
      const speaker =
        entry.role === 'user'
          ? 'You: '
          : entry.role === 'tutor'
            ? 'Polly: '
            : '';
      return makeEl(
        'div',
        {className: cls},
        makeEl('span', {className: 'sr-only', text: speaker}),
        entry.text + (entry.final ? '' : ' …'),
      );
    }),
  );
  container.scrollTop = container.scrollHeight;
}

export function initApp(tutorDeps?: TutorDependencies) {
  const telemetry = tutorDeps?.telemetry ?? appTelemetry;
  const memory = tutorDeps?.memory ?? new TutorMemoryStore();
  (window as unknown as {__VOCAB_OTEL__?: typeof telemetry}).__VOCAB_OTEL__ =
    telemetry;

  const game = createGameController();
  const a2uiHost =
    tutorDeps?.uiHost ?? createA2UISurfaceHost(requireEl('a2ui-surface-root'));
  a2uiHost.applyUiAdaptations(memory.getSnapshot().uiAdaptations);
  const disposeMenus = initMenus();

  telemetry.log('INFO', 'app.init', 'Vocab Sketchbook initialized', {
    'app.quiz.mode': game.state.mode,
    'app.quiz.tier': game.state.tier,
    'app.quiz.group': game.state.group,
  });

  const layout = requireEl('app-layout');
  const panel = requireEl('ai-tutor-panel');
  const statusDot = requireEl('ai-status-dot');
  const statusText = requireEl('ai-status-text');
  const btnToggle = requireEl<HTMLButtonElement>('btn-ai-toggle');
  const btnMute = requireEl<HTMLButtonElement>('btn-ai-mute');
  const btnKeyToggle = requireEl<HTMLButtonElement>('btn-ai-key-toggle');
  const keyBox = requireEl('ai-key-box');
  const keyInput = requireEl<HTMLInputElement>('ai-api-key');
  const keyRemember = requireEl<HTMLInputElement>('ai-key-remember');
  const btnKeySave = requireEl<HTMLButtonElement>('btn-ai-key-save');
  const btnKeyClear = requireEl<HTMLButtonElement>('btn-ai-key-clear');
  const voiceSelect = requireEl<HTMLSelectElement>('ai-voice-select');
  const modelInput = requireEl<HTMLInputElement>('ai-model-input');
  const transcriptEl = requireEl('ai-transcript');
  const textForm = requireEl<HTMLFormElement>('ai-text-form');
  const textInput = requireEl<HTMLInputElement>('ai-text-input');
  const btnTextSend = requireEl<HTMLButtonElement>('btn-ai-text-send');

  // Populate voice selector safely via DOM APIs.
  voiceSelect.replaceChildren(
    ...ALLOWED_VOICES.map((v) => {
      const opt = makeEl('option', {text: v});
      opt.value = v;
      return opt;
    }),
  );
  voiceSelect.value = 'Puck';
  modelInput.value = DEFAULT_LIVE_MODEL;

  // Keep the user's API key in memory by default (optional sessionStorage for current tab).
  let apiKeyMemory = readSessionApiKey();
  if (apiKeyMemory) {
    keyRemember.checked = true;
  }

  function updateKeyUi(): void {
    const hasKey = apiKeyMemory.length > 0;
    btnKeyToggle.textContent = hasKey ? 'Settings' : 'Add API key';
    btnKeyToggle.classList.toggle('needs-key', !hasKey);
    btnKeyClear.classList.toggle('hidden', !hasKey);
  }

  function setKeyBoxOpen(open: boolean): void {
    keyBox.classList.toggle('hidden', !open);
    btnKeyToggle.setAttribute('aria-expanded', String(open));
  }

  /** Docks the tutor beside the game in Voice Tutor mode or while a session is live. */
  function updatePanelVisibility(): void {
    const show = game.state.mode === 'ai' || tutor.isActive;
    panel.classList.toggle('hidden', !show);
    layout.classList.toggle('has-tutor', show);
  }

  function updateTutorControls(status: TutorStatus, detail?: string): void {
    for (const s of TUTOR_STATUSES) {
      statusDot.classList.toggle(`is-${s}`, s === status);
    }
    statusText.textContent = statusLabel(
      status,
      apiKeyMemory.length > 0,
      detail,
    );
    const active = status !== 'idle' && status !== 'error';
    btnToggle.textContent = active ? 'Stop' : 'Start talking';
    btnToggle.classList.toggle('btn-coral', active);
    btnToggle.classList.toggle('btn-mint', !active);
    // Mute and the text box only matter during a session, so they stay out of the way until then.
    btnMute.disabled = !active;
    btnMute.classList.toggle('hidden', !active);
    btnMute.textContent = tutor.isMuted ? 'Unmute' : 'Mute';
    textInput.disabled = !active;
    btnTextSend.disabled = !active;
    textForm.classList.toggle('hidden', !active);
    updatePanelVisibility();
  }

  const tutor = new VocabLiveTutor(
    game,
    {
      onStatus: updateTutorControls,
      onTranscriptUpdate: (entries) => renderTranscript(transcriptEl, entries),
    },
    {
      ...tutorDeps,
      memory,
      uiHost: a2uiHost,
      telemetry,
    },
  );

  btnKeyToggle.addEventListener('click', () => {
    const open = keyBox.classList.contains('hidden');
    setKeyBoxOpen(open);
    if (open) {
      keyInput.value = apiKeyMemory;
      keyInput.focus();
    }
  });

  btnKeySave.addEventListener('click', () => {
    const next = keyInput.value.trim();
    apiKeyMemory = next;
    writeSessionApiKey(keyRemember.checked ? next : '');
    keyInput.value = '';
    setKeyBoxOpen(false);
    updateKeyUi();
    if (!tutor.isActive) {
      statusText.textContent = statusLabel('idle', next.length > 0);
    }
  });

  btnKeyClear.addEventListener('click', () => {
    apiKeyMemory = '';
    keyInput.value = '';
    writeSessionApiKey('');
    if (tutor.isActive) tutor.stop();
    updateKeyUi();
    statusText.textContent = statusLabel('idle', false);
  });

  btnToggle.addEventListener('click', async () => {
    if (tutor.isActive) {
      tutor.stop();
      return;
    }
    if (!apiKeyMemory) {
      setKeyBoxOpen(true);
      keyInput.focus();
      statusText.textContent = statusLabel('idle', false);
      return;
    }
    try {
      await tutor.start({
        apiKey: apiKeyMemory,
        model: modelInput.value.trim() || DEFAULT_LIVE_MODEL,
        voiceName: voiceSelect.value as VoiceName,
      });
    } catch {
      // Status banner already updated by VocabLiveTutor.
    }
  });

  btnMute.addEventListener('click', () => {
    const muted = tutor.toggleMute();
    btnMute.textContent = muted ? 'Unmute' : 'Mute';
  });

  textForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!tutor.isActive) return;
    const msg = textInput.value.trim();
    if (!msg) return;
    textInput.value = '';
    tutor.sendUserMessage(msg);
  });

  let lastSurfaceWordId = game.getSnapshot().currentWord?.id;
  game.onCardChange((snap) => {
    updatePanelVisibility();
    const nextWordId = snap.currentWord?.id;
    if (nextWordId !== lastSurfaceWordId) {
      lastSurfaceWordId = nextWordId;
      a2uiHost.clear();
    }
  });

  // Wire optional OTel telemetry inspector & OTLP export controls in the Settings menu.
  const otelCountEl = document.getElementById('otel-count');
  const otelEndpointInput = document.getElementById(
    'otel-endpoint',
  ) as HTMLInputElement | null;
  const btnOtelSave = document.getElementById('btn-otel-save');
  const btnOtelExport = document.getElementById('btn-otel-export');
  const otelStatusEl = document.getElementById('otel-status');

  const updateOtelCount = (): void => {
    if (otelCountEl) {
      otelCountEl.textContent = `${telemetry.getSpans().length} spans · ${telemetry.getLogs().length} logs`;
    }
  };
  const unsubscribeTelemetry = telemetry.subscribe(updateOtelCount);
  updateOtelCount();

  if (otelEndpointInput) {
    otelEndpointInput.value = telemetry.getEndpoint();
  }
  btnOtelSave?.addEventListener('click', () => {
    const val = otelEndpointInput?.value ?? '';
    telemetry.setEndpoint(val);
    if (otelStatusEl) {
      otelStatusEl.textContent = val.trim()
        ? 'OTLP endpoint saved.'
        : 'OTLP endpoint cleared.';
      otelStatusEl.classList.remove('hidden');
    }
  });
  btnOtelExport?.addEventListener('click', () => {
    const json = telemetry.exportOtlpJson();
    const blob = new Blob([json], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vocab-otel-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  window.addEventListener('beforeunload', () => {
    tutor.stop();
    unsubscribeTelemetry();
    game.dispose?.();
    disposeMenus();
  });

  updateKeyUi();
  updateTutorControls('idle');
  renderTranscript(transcriptEl, []);

  return {game, tutor, a2uiHost, memory, telemetry};
}

// Auto-boot in the browser unless a test harness explicitly opts into manual init.
if (
  !(window as unknown as {__VOCAB_MANUAL_INIT__?: boolean})
    .__VOCAB_MANUAL_INIT__
) {
  initApp();
}
