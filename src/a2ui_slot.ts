import type {UiAdaptations} from './agent/memory.ts';
import {makeEl} from './dom.ts';

/**
 * Dynamic adaptive UI surface host mounted on `#a2ui-surface-root`.
 *
 * Renders structured generative study cards (etymology breakdowns, confusable-word
 * comparisons, mnemonics, mini study plans) using safe DOM construction (no innerHTML),
 * and applies agent-requested UI layout/theme adaptations on `document.documentElement`.
 */

export type StudySurfaceKind =
  | 'etymology'
  | 'comparison'
  | 'mnemonic'
  | 'study_plan'
  | 'custom';

export interface StudySurfaceItem {
  readonly label: string;
  readonly detail: string;
}

export interface StudySurfacePayload {
  readonly kind: StudySurfaceKind;
  readonly title: string;
  readonly subtitle?: string;
  readonly items?: readonly StudySurfaceItem[];
  readonly chips?: readonly string[];
  readonly tip?: string;
}

export interface A2UISurfaceMessage {
  surfaceId: string;
  payload: StudySurfacePayload | Record<string, unknown>;
}

export interface A2UISurfaceHost {
  readonly container: HTMLElement;
  mount(message: A2UISurfaceMessage): void;
  applyUiAdaptations(adaptations: UiAdaptations): void;
  clear(): void;
}

const KIND_LABELS: Record<StudySurfaceKind, string> = {
  etymology: 'Word Roots',
  comparison: 'Compare Words',
  mnemonic: 'Memory Hook',
  study_plan: 'Study Plan',
  custom: 'Study Card',
};

function isStudyPayload(payload: unknown): payload is StudySurfacePayload {
  return (
    payload !== null &&
    typeof payload === 'object' &&
    typeof (payload as {title?: unknown}).title === 'string'
  );
}

/** Creates the adaptive study-surface renderer and root UI-adaptation applier. */
export function createA2UISurfaceHost(container: HTMLElement): A2UISurfaceHost {
  const host: A2UISurfaceHost = {
    container,

    mount(message: A2UISurfaceMessage): void {
      container.dataset.lastSurfaceId = message.surfaceId;
      container.replaceChildren();

      if (isStudyPayload(message.payload)) {
        const p = message.payload;
        const kind: StudySurfaceKind =
          p.kind in KIND_LABELS ? p.kind : 'custom';

        const dismissBtn = makeEl('button', {
          type: 'button',
          className: 'ghost-btn a2ui-close-btn font-hand',
          text: '×',
          attrs: {'aria-label': 'Dismiss study card', title: 'Dismiss'},
        });
        dismissBtn.addEventListener('click', () => host.clear());

        const header = makeEl(
          'div',
          {className: 'row-between a2ui-head'},
          makeEl(
            'div',
            {className: 'row gap-xs'},
            makeEl('span', {
              className: 'sketch-pill swatch-plum font-hand a2ui-kind-pill',
              text: KIND_LABELS[kind],
            }),
            makeEl('strong', {
              className: 'font-hand a2ui-title',
              text: p.title,
            }),
          ),
          dismissBtn,
        );

        const children: Array<Node | string> = [header];

        if (p.subtitle) {
          children.push(
            makeEl('p', {className: 'a2ui-subtitle', text: p.subtitle}),
          );
        }

        if (Array.isArray(p.items) && p.items.length > 0) {
          const list = makeEl(
            'div',
            {
              className:
                kind === 'comparison' ? 'a2ui-grid' : 'a2ui-items stack-xs',
            },
            ...p.items.map((item) =>
              makeEl(
                'div',
                {className: 'a2ui-item'},
                makeEl('span', {
                  className: 'a2ui-item-label font-hand',
                  text: item.label,
                }),
                makeEl('span', {
                  className: 'a2ui-item-detail',
                  text: item.detail,
                }),
              ),
            ),
          );
          children.push(list);
        }

        if (Array.isArray(p.chips) && p.chips.length > 0) {
          children.push(
            makeEl(
              'div',
              {className: 'row gap-xs a2ui-chips'},
              ...p.chips.map((chip) =>
                makeEl('span', {
                  className: 'sketch-pill font-hand a2ui-chip',
                  text: chip,
                }),
              ),
            ),
          );
        }

        if (p.tip) {
          children.push(
            makeEl('p', {className: 'text-note a2ui-tip', text: p.tip}),
          );
        }

        container.appendChild(
          makeEl(
            'div',
            {className: 'a2ui-card stack-sm animate-pop'},
            ...children,
          ),
        );
      }

      container.classList.remove('hidden');
    },

    applyUiAdaptations(adaptations: UiAdaptations): void {
      if (typeof document === 'undefined') return;
      const root = document.documentElement;
      root.classList.toggle(
        'ui-scale-compact',
        adaptations.cardScale === 'compact',
      );
      root.classList.toggle(
        'ui-scale-large',
        adaptations.cardScale === 'large',
      );
      root.classList.toggle('ui-hide-sketch', !adaptations.showSketch);
      root.classList.toggle('ui-hide-group-badge', !adaptations.showGroupBadge);
      root.classList.toggle('ui-focus-mode', adaptations.focusMode);
      if (adaptations.accentPreset === 'default') {
        delete root.dataset.accent;
      } else {
        root.dataset.accent = adaptations.accentPreset;
      }
    },

    clear(): void {
      container.replaceChildren();
      delete container.dataset.lastSurfaceId;
      container.classList.add('hidden');
    },
  };
  return host;
}
