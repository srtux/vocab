import {describe, expect, it} from 'vitest';
import {formatMemoryForPrompt, TutorMemoryStore} from '../src/agent/memory.ts';
import {truncateAttr, VocabTelemetry} from '../src/telemetry/otel.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('VocabTelemetry (OTel GenAI Semconv v2)', () => {
  it('emits correlated invoke_agent -> call_llm -> execute_tool spans and OTLP logs', () => {
    const posted: Array<{url: string; body: string}> = [];
    const tel = new VocabTelemetry({
      storage: createMemoryStorage(),
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        posted.push({url: String(url), body: String(init?.body ?? '')});
        return new Response(null, {status: 200});
      }) as typeof fetch,
    });
    tel.setEndpoint('http://localhost:4318');
    tel.setConversationId('session-test-1');

    const root = tel.startSpan('invoke_agent polly_vocab_tutor', {
      'gen_ai.operation.name': 'invoke_agent',
      'gen_ai.request.model': 'gemini-3.8-live',
    });
    const child = tel.startSpan('execute_tool next_card', {
      'gen_ai.operation.name': 'execute_tool',
      'gen_ai.tool.name': 'next_card',
    });
    const log = tel.log('INFO', 'agent.tool.executed', 'Executed next_card');
    child.end({ok: true});
    root.end({ok: true});

    const spans = tel.getSpans();
    expect(spans.length).toBe(2);
    expect(spans[0].traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(spans[0].spanId).toMatch(/^[0-9a-f]{16}$/);
    expect(spans[0].parentSpanId).toBe(root.spanId);
    expect(spans[0].traceId).toBe(root.traceId);
    expect(log.traceId).toBe(root.traceId);
    expect(log.spanId).toBe(child.spanId);
    expect(log.severityNumber).toBe(9);

    const exported = JSON.parse(tel.exportOtlpJson()) as {
      traces: {resourceSpans: unknown[]};
      logs: {resourceLogs: unknown[]};
    };
    expect(exported.traces.resourceSpans.length).toBe(1);
    expect(exported.logs.resourceLogs.length).toBe(1);
    expect(posted.some((p) => p.url.endsWith('/v1/traces'))).toBe(true);
    expect(posted.some((p) => p.url.endsWith('/v1/logs'))).toBe(true);
  });

  it('truncates oversized string attributes cleanly to 4096 bytes', () => {
    const big = 'x'.repeat(5000);
    const truncated = truncateAttr(big);
    expect(truncated.length).toBeLessThanOrEqual(4096);
    expect(truncated.endsWith('...[truncated]')).toBe(true);
  });
});

describe('TutorMemoryStore', () => {
  it('persists preferences, goals, notes, mistakes, and UI adaptations across reloads', () => {
    const storage = createMemoryStorage();
    const store = new TutorMemoryStore(storage);

    store.updatePreferences({
      verbosity: 'ultra-brief',
      spellNewWords: true,
      autoAdvance: true,
    });
    store.updateUiAdaptations({
      cardScale: 'large',
      focusMode: true,
      accentPreset: 'high-contrast',
    });
    store.addGoal('Target 1600 SAT');
    store.addNote('Likes Latin etymology clues', 'hint');
    store.recordMistake('ebullient');
    store.recordMistake('ebullient');

    // Reload from same storage to verify persistence.
    const reloaded = new TutorMemoryStore(storage);
    const snap = reloaded.getSnapshot();
    expect(snap.preferences.autoAdvance).toBe(true);
    expect(snap.uiAdaptations.cardScale).toBe('large');
    expect(snap.uiAdaptations.accentPreset).toBe('high-contrast');
    expect(snap.goals).toEqual(['Target 1600 SAT']);
    expect(snap.notes[0].text).toBe('Likes Latin etymology clues');
    expect(snap.recentMistakes[0]).toMatchObject({word: 'ebullient', count: 2});

    const promptBlock = formatMemoryForPrompt(snap);
    expect(promptBlock).toContain('Target 1600 SAT');
    expect(promptBlock).toContain('ebullient (2x)');

    reloaded.forget('etymology');
    expect(reloaded.getSnapshot().notes).toEqual([]);
  });
});
