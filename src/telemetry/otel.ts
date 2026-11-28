/**
 * Lightweight, zero-dependency OpenTelemetry (OTel) GenAI Semantic Conventions v2
 * tracer and structured logger for Vocab Sketchbook.
 *
 * Produces OTLP/HTTP JSON-compatible spans (`invoke_agent`, `call_llm`,
 * `execute_tool`, and app UI/quiz spans) and trace-correlated `LogRecord` entries,
 * keeps bounded in-memory ring buffers for DevTools inspection/JSON export, and
 * optionally forwards batches to a user-configured OTLP/HTTP endpoint.
 */

export type OtelAttrValue =
  | string
  | number
  | boolean
  | readonly string[]
  | readonly number[]
  | readonly boolean[];

export type OtelAttributes = Record<string, OtelAttrValue | undefined>;

export type OtelSeverity = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface OtelSpanRecord {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly name: string;
  readonly kind: 1 | 2 | 3; // 1=INTERNAL, 2=SERVER, 3=CLIENT
  readonly startTimeUnixNano: string;
  readonly endTimeUnixNano: string;
  readonly durationMs: number;
  readonly status: {readonly code: 1 | 2; readonly message?: string};
  readonly attributes: Record<string, OtelAttrValue>;
}

export interface OtelLogRecord {
  readonly timeUnixNano: string;
  readonly severityNumber: 5 | 9 | 13 | 17;
  readonly severityText: OtelSeverity;
  readonly body: string;
  readonly traceId?: string;
  readonly spanId?: string;
  readonly attributes: Record<string, OtelAttrValue>;
}

export interface ActiveSpanHandle {
  readonly traceId: string;
  readonly spanId: string;
  setAttribute(key: string, value: OtelAttrValue | undefined): void;
  setAttributes(attrs: OtelAttributes): void;
  end(status?: {ok: boolean; message?: string}): OtelSpanRecord;
}

export interface TelemetryOptions {
  serviceName?: string;
  serviceVersion?: string;
  agentName?: string;
  maxSpans?: number;
  maxLogs?: number;
  storage?: Storage | null;
  fetchImpl?: typeof fetch;
  consoleEcho?: boolean;
}

export const OTEL_ENDPOINT_STORAGE_KEY = 'vocab_sketchbook_otel_endpoint_v1';
const MAX_ATTR_BYTES = 4096;

const SEVERITY_NUMBERS: Record<OtelSeverity, 5 | 9 | 13 | 17> = {
  DEBUG: 5,
  INFO: 9,
  WARN: 13,
  ERROR: 17,
};

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function nowUnixNano(): string {
  const ms = Date.now();
  return `${ms}000000`;
}

/** Caps string attributes to 4096 bytes per OTel / collector attribute limits. */
export function truncateAttr(value: string, maxBytes = MAX_ATTR_BYTES): string {
  if (value.length <= maxBytes) return value;
  return `${value.slice(0, Math.max(0, maxBytes - 15))}...[truncated]`;
}

function sanitizeAttributes(
  raw: OtelAttributes | undefined,
): Record<string, OtelAttrValue> {
  const out: Record<string, OtelAttrValue> = {};
  if (!raw) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined) continue;
    if (typeof v === 'string') {
      out[k] = truncateAttr(v);
    } else if (typeof v === 'number') {
      if (Number.isFinite(v)) out[k] = v;
    } else if (typeof v === 'boolean') {
      out[k] = v;
    } else if (Array.isArray(v)) {
      out[k] = v.map((item) =>
        typeof item === 'string' ? truncateAttr(item, 512) : item,
      ) as OtelAttrValue;
    }
  }
  return out;
}

function toOtlpAnyValue(value: OtelAttrValue): Record<string, unknown> {
  if (typeof value === 'string') return {stringValue: value};
  if (typeof value === 'boolean') return {boolValue: value};
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? {intValue: String(value)}
      : {doubleValue: value};
  }
  return {
    arrayValue: {
      values: value.map((v) => toOtlpAnyValue(v)),
    },
  };
}

function toOtlpKvList(
  attrs: Record<string, OtelAttrValue>,
): Array<{key: string; value: Record<string, unknown>}> {
  return Object.entries(attrs).map(([key, value]) => ({
    key,
    value: toOtlpAnyValue(value),
  }));
}

/** Browser-native OTel GenAI Semconv v2 telemetry collector and optional OTLP exporter. */
export class VocabTelemetry {
  readonly serviceName: string;
  readonly serviceVersion: string;
  readonly agentName: string;

  private readonly maxSpans: number;
  private readonly maxLogs: number;
  private readonly storage: Storage | null;
  private readonly fetchImpl?: typeof fetch;
  private readonly consoleEcho: boolean;

  private readonly spans: OtelSpanRecord[] = [];
  private readonly logs: OtelLogRecord[] = [];
  private readonly spanStack: Array<{traceId: string; spanId: string}> = [];
  private conversationId = `conv_${randomHex(8)}`;
  private otlpEndpoint = '';
  private readonly listeners = new Set<() => void>();

  constructor(options: TelemetryOptions = {}) {
    this.serviceName = options.serviceName ?? 'vocab-sketchbook';
    this.serviceVersion = options.serviceVersion ?? '1.0.0';
    this.agentName = options.agentName ?? 'polly_vocab_tutor';
    this.maxSpans = options.maxSpans ?? 500;
    this.maxLogs = options.maxLogs ?? 1000;
    this.storage =
      options.storage !== undefined
        ? options.storage
        : typeof localStorage !== 'undefined'
          ? localStorage
          : null;
    this.fetchImpl =
      options.fetchImpl ??
      (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
    this.consoleEcho = options.consoleEcho ?? false;
    this.loadEndpoint();
  }

  private loadEndpoint(): void {
    if (!this.storage) return;
    try {
      const saved = this.storage.getItem(OTEL_ENDPOINT_STORAGE_KEY);
      if (saved) this.otlpEndpoint = saved.trim();
    } catch {
      // Ignore restricted storage.
    }
  }

  getConversationId(): string {
    return this.conversationId;
  }

  setConversationId(id: string): void {
    if (id.trim()) this.conversationId = id.trim();
  }

  getEndpoint(): string {
    return this.otlpEndpoint;
  }

  setEndpoint(url: string): void {
    const clean = url.trim().replace(/\/+$/, '');
    this.otlpEndpoint = clean;
    if (this.storage) {
      try {
        if (clean) this.storage.setItem(OTEL_ENDPOINT_STORAGE_KEY, clean);
        else this.storage.removeItem(OTEL_ENDPOINT_STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Isolate listener failures.
      }
    }
  }

  getActiveContext(): {traceId?: string; spanId?: string} {
    const top = this.spanStack[this.spanStack.length - 1];
    return top ? {traceId: top.traceId, spanId: top.spanId} : {};
  }

  /** Starts an OTel span correlated with the active parent span (or a new trace). */
  startSpan(
    name: string,
    attributes?: OtelAttributes,
    options: {
      parent?: {traceId: string; spanId: string};
      kind?: 1 | 2 | 3;
    } = {},
  ): ActiveSpanHandle {
    const inherited =
      options.parent ?? this.spanStack[this.spanStack.length - 1];
    const traceId = inherited?.traceId ?? randomHex(16);
    const parentSpanId = inherited?.spanId;
    const spanId = randomHex(8);
    const startMs = Date.now();
    const startTimeUnixNano = nowUnixNano();
    const attrs = sanitizeAttributes({
      'gen_ai.conversation.id': this.conversationId,
      'gen_ai.session.id': this.conversationId,
      'gen_ai.agent.name': this.agentName,
      ...attributes,
    });
    const entry = {traceId, spanId};
    this.spanStack.push(entry);
    let ended = false;

    const handle: ActiveSpanHandle = {
      traceId,
      spanId,
      setAttribute(key, value) {
        if (ended || value === undefined) return;
        const clean = sanitizeAttributes({[key]: value});
        if (key in clean) attrs[key] = clean[key];
      },
      setAttributes(more) {
        if (ended) return;
        Object.assign(attrs, sanitizeAttributes(more));
      },
      end: (status = {ok: true}) => {
        if (ended) {
          return this.spans[this.spans.length - 1];
        }
        ended = true;
        const stackIdx = this.spanStack.lastIndexOf(entry);
        if (stackIdx >= 0) this.spanStack.splice(stackIdx, 1);

        const endMs = Date.now();
        const record: OtelSpanRecord = {
          traceId,
          spanId,
          parentSpanId,
          name,
          kind: options.kind ?? 1,
          startTimeUnixNano,
          endTimeUnixNano: nowUnixNano(),
          durationMs: Math.max(0, endMs - startMs),
          status: status.ok
            ? {code: 1}
            : {
                code: 2,
                message: status.message
                  ? truncateAttr(status.message, 512)
                  : 'error',
              },
          attributes: attrs,
        };
        this.spans.push(record);
        if (this.spans.length > this.maxSpans) {
          this.spans.splice(0, this.spans.length - this.maxSpans);
        }
        this.notify();
        this.exportOtlp('/v1/traces', this.toOtlpTracesPayload([record]));
        return record;
      },
    };
    return handle;
  }

  /** Runs a synchronous or async function inside a tracked span. */
  withSpan<T>(
    name: string,
    attributes: OtelAttributes,
    fn: (span: ActiveSpanHandle) => T,
  ): T {
    const span = this.startSpan(name, attributes);
    try {
      const result = fn(span);
      if (result instanceof Promise) {
        return result.then(
          (val) => {
            span.end({ok: true});
            return val;
          },
          (err: unknown) => {
            span.end({
              ok: false,
              message: err instanceof Error ? err.message : String(err),
            });
            throw err;
          },
        ) as T;
      }
      span.end({ok: true});
      return result;
    } catch (err) {
      span.end({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  /** Emits a trace-correlated structured OTel log record. */
  log(
    severity: OtelSeverity,
    eventName: string,
    body: string,
    attributes?: OtelAttributes,
    contextOverride?: {traceId?: string; spanId?: string},
  ): OtelLogRecord {
    const active = contextOverride ?? this.getActiveContext();
    const record: OtelLogRecord = {
      timeUnixNano: nowUnixNano(),
      severityNumber: SEVERITY_NUMBERS[severity],
      severityText: severity,
      body: truncateAttr(body),
      traceId: active.traceId,
      spanId: active.spanId,
      attributes: sanitizeAttributes({
        'event.name': eventName,
        'gen_ai.conversation.id': this.conversationId,
        'gen_ai.agent.name': this.agentName,
        ...attributes,
      }),
    };
    this.logs.push(record);
    if (this.logs.length > this.maxLogs) {
      this.logs.splice(0, this.logs.length - this.maxLogs);
    }
    if (this.consoleEcho && typeof console !== 'undefined') {
      const fn =
        severity === 'ERROR'
          ? console.error
          : severity === 'WARN'
            ? console.warn
            : console.debug;
      fn(`[OTel:${eventName}]`, body, record.attributes);
    }
    this.notify();
    this.exportOtlp('/v1/logs', this.toOtlpLogsPayload([record]));
    return record;
  }

  getSpans(): readonly OtelSpanRecord[] {
    return this.spans.slice();
  }

  getLogs(): readonly OtelLogRecord[] {
    return this.logs.slice();
  }

  clear(): void {
    this.spans.length = 0;
    this.logs.length = 0;
    this.notify();
  }

  private resourcePayload(): {
    attributes: Array<{key: string; value: Record<string, unknown>}>;
  } {
    return {
      attributes: toOtlpKvList({
        'service.name': this.serviceName,
        'service.version': this.serviceVersion,
        'gen_ai.agent.name': this.agentName,
        'gen_ai.system': 'gemini',
        'gen_ai.provider.name': 'google',
      }),
    };
  }

  /** Formats spans as a standard OTLP/HTTP JSON ExportTraceServiceRequest payload. */
  toOtlpTracesPayload(
    spans: readonly OtelSpanRecord[] = this.spans,
  ): Record<string, unknown> {
    return {
      resourceSpans: [
        {
          resource: this.resourcePayload(),
          scopeSpans: [
            {
              scope: {
                name: 'vocab-sketchbook-otel',
                version: this.serviceVersion,
              },
              spans: spans.map((s) => ({
                traceId: s.traceId,
                spanId: s.spanId,
                ...(s.parentSpanId ? {parentSpanId: s.parentSpanId} : {}),
                name: s.name,
                kind: s.kind,
                startTimeUnixNano: s.startTimeUnixNano,
                endTimeUnixNano: s.endTimeUnixNano,
                attributes: toOtlpKvList(s.attributes),
                status: s.status,
              })),
            },
          ],
        },
      ],
    };
  }

  /** Formats logs as a standard OTLP/HTTP JSON ExportLogsServiceRequest payload. */
  toOtlpLogsPayload(
    logs: readonly OtelLogRecord[] = this.logs,
  ): Record<string, unknown> {
    return {
      resourceLogs: [
        {
          resource: this.resourcePayload(),
          scopeLogs: [
            {
              scope: {
                name: 'vocab-sketchbook-otel',
                version: this.serviceVersion,
              },
              logRecords: logs.map((l) => ({
                timeUnixNano: l.timeUnixNano,
                severityNumber: l.severityNumber,
                severityText: l.severityText,
                body: {stringValue: l.body},
                ...(l.traceId ? {traceId: l.traceId} : {}),
                ...(l.spanId ? {spanId: l.spanId} : {}),
                attributes: toOtlpKvList(l.attributes),
              })),
            },
          ],
        },
      ],
    };
  }

  /** Returns a combined OTLP JSON bundle of all recorded traces and logs. */
  exportOtlpJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        conversationId: this.conversationId,
        traces: this.toOtlpTracesPayload(),
        logs: this.toOtlpLogsPayload(),
      },
      null,
      2,
    );
  }

  private exportOtlp(path: string, payload: Record<string, unknown>): void {
    if (!this.otlpEndpoint || !this.fetchImpl) return;
    try {
      void this.fetchImpl(`${this.otlpEndpoint}${path}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {
        // Never disrupt app UX if an optional local/remote OTLP collector is unreachable.
      });
    } catch {
      // Ignore sync fetch errors.
    }
  }
}

/** Shared application telemetry instance. */
export const appTelemetry = new VocabTelemetry();
