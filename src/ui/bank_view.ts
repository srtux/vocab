import {makeEl, requireEl} from '../dom.ts';
import {renderWordDrawing} from '../drawings/index.ts';
import type {QuizEngine} from '../quiz_engine.ts';
import {getWordCounts} from '../storage.ts';
import type {BankFilterOptions, BankStatusFilter, WordEntry} from '../types.ts';
import {WORDS, WORD_BY_ID, WORD_GROUPS} from '../words.ts';
import {highlightedExample, tierSwatchClass} from './text_fragments.ts';

/**
 * Manages the Word Bank gallery view, including dynamic filter counts and
 * lazy `IntersectionObserver` canvas rendering so large packs stay responsive.
 */
export class BankView {
  private readonly engine: QuizEngine;
  private observer: IntersectionObserver | null = null;
  private readonly renderedCanvases = new WeakSet<HTMLCanvasElement>();

  private readonly searchInput: HTMLInputElement;
  private readonly tierSelect: HTMLSelectElement;
  private readonly groupSelect: HTMLSelectElement | null;
  private readonly statusSelect: HTMLSelectElement;
  private readonly hideCheckbox: HTMLInputElement;
  private readonly countEl: HTMLElement;
  private readonly gridEl: HTMLElement;

  constructor(engine: QuizEngine) {
    this.engine = engine;
    this.searchInput = requireEl<HTMLInputElement>('bank-search');
    this.tierSelect = requireEl<HTMLSelectElement>('bank-tier');
    this.groupSelect = document.getElementById(
      'bank-group',
    ) as HTMLSelectElement | null;
    this.statusSelect = requireEl<HTMLSelectElement>('bank-status');
    this.hideCheckbox = requireEl<HTMLInputElement>('bank-hide');
    this.countEl = requireEl('bank-count');
    this.gridEl = requireEl('bank-grid');
    this.syncDynamicLabels();
  }

  /** Updates the search hint, level options, and group options so their counts match `WORDS`. */
  syncDynamicLabels(): void {
    const {total, byTier} = getWordCounts();
    this.searchInput.placeholder = `Search ${total} words, meanings, or groups...`;
    const optLabels: Record<string, string> = {
      all: `All levels (${total})`,
      '1': `Core (${byTier[1]})`,
      '2': `Intermediate (${byTier[2]})`,
      '3': `Advanced (${byTier[3]})`,
    };
    for (const opt of Array.from(this.tierSelect.options)) {
      const label = optLabels[opt.value];
      if (label) opt.textContent = label;
    }
    if (this.groupSelect) {
      const prev = this.groupSelect.value || 'all';
      this.groupSelect.replaceChildren(
        makeEl('option', {
          attrs: {value: 'all'},
          text: `All groups (${total})`,
        }),
        ...WORD_GROUPS.map((g) =>
          makeEl('option', {
            attrs: {value: g.id},
            text: `${g.name} (${g.count})`,
          }),
        ),
      );
      this.groupSelect.value =
        prev === 'all' || WORD_GROUPS.some((g) => g.id === prev) ? prev : 'all';
    }
  }

  private buildCard(w: WordEntry): HTMLElement {
    const starred = this.engine.getStat(w.id).bookmarked;
    const known = this.engine.isMastered(w.id);
    const hideMeanings = this.engine.state.bankHide;

    const title = makeEl(
      'div',
      {},
      makeEl('span', {
        className: 'font-hand bank-word-title',
        text: w.word,
      }),
      ' ',
      makeEl('span', {
        className: 'bank-word-pos',
        text: w.part_of_speech,
      }),
    );

    const knownBtn = makeEl('button', {
      type: 'button',
      className: known
        ? 'sketch-btn btn-mint bank-known-btn font-hand'
        : 'sketch-btn bank-known-btn font-hand',
      text: known ? '✓ Known' : 'Know it',
      dataset: {bankKnown: w.id},
      attrs: {'aria-pressed': String(known)},
    });

    const starBtn = makeEl('button', {
      type: 'button',
      className: starred
        ? 'sketch-btn btn-amber bank-star-btn'
        : 'sketch-btn bank-star-btn',
      text: starred ? '★' : '☆',
      dataset: {bankStar: w.id},
      attrs: {'aria-label': starred ? 'Unsave word' : 'Save for review'},
    });

    const actions = makeEl(
      'div',
      {className: 'row gap-xs'},
      makeEl('span', {
        className: `sketch-pill font-hand ${tierSwatchClass(w.tier)}`,
        text: w.tier_name,
      }),
      knownBtn,
      starBtn,
    );

    const sketch = makeEl(
      'div',
      {className: 'sketch-paper-frame bank-sketch-frame'},
      makeEl('canvas', {
        className: 'bank-mini-canvas',
        dataset: {miniWord: w.id},
      }),
    );

    const definition = makeEl('p', {
      className: hideMeanings ? 'bank-def is-collapsible' : 'bank-def',
      text: w.definition,
    });

    const example = makeEl(
      'p',
      {className: 'bank-example'},
      highlightedExample(w),
    );

    const groupTag = makeEl(
      'div',
      {className: 'row gap-xs'},
      makeEl('span', {
        className: 'sketch-pill font-hand bank-group-pill',
        text: w.group_name,
      }),
    );

    const card = makeEl(
      'div',
      {className: 'sketch-box stack-sm bank-card'},
      makeEl('div', {className: 'row-between'}, title, actions),
      groupTag,
      sketch,
    );

    if (hideMeanings) {
      card.append(
        makeEl(
          'details',
          {className: 'bank-details'},
          makeEl('summary', {
            className: 'font-hand bank-details-summary',
            text: 'Show meaning',
          }),
          definition,
          example,
        ),
      );
    } else {
      card.append(definition, example);
    }
    return card;
  }

  private drawCanvas(cv: HTMLCanvasElement): void {
    if (this.renderedCanvases.has(cv)) return;
    const entry = WORD_BY_ID.get(Number(cv.dataset.miniWord));
    if (!entry) return;
    this.renderedCanvases.add(cv);
    renderWordDrawing(cv, entry, 0, 0);
  }

  private observeCanvases(): void {
    this.observer?.disconnect();
    this.observer = null;

    const canvases = Array.from(
      this.gridEl.querySelectorAll<HTMLCanvasElement>('canvas[data-mini-word]'),
    );
    if (canvases.length === 0) return;

    if (typeof IntersectionObserver !== 'function') {
      requestAnimationFrame(() => {
        for (const cv of canvases) this.drawCanvas(cv);
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const item of entries) {
          if (!item.isIntersecting) continue;
          const cv = item.target as HTMLCanvasElement;
          this.drawCanvas(cv);
          observer.unobserve(cv);
        }
      },
      {rootMargin: '240px 0px'},
    );
    this.observer = observer;
    for (const cv of canvases) {
      observer.observe(cv);
    }
  }

  render(): void {
    const list = this.engine.filterBankEntries({
      query: this.searchInput.value,
      tier: this.tierSelect.value as 'all' | '1' | '2' | '3',
      group: this.groupSelect?.value ?? 'all',
      status: this.statusSelect.value as BankStatusFilter,
    });

    this.countEl.textContent = `Showing ${list.length} of ${WORDS.length}`;
    if (!list.length) {
      this.observer?.disconnect();
      this.gridEl.replaceChildren(
        makeEl('div', {
          className: 'sketch-box font-hand bank-empty',
          text: 'No words match that filter.',
        }),
      );
      return;
    }

    this.gridEl.replaceChildren(...list.map((w) => this.buildCard(w)));
    this.observeCanvases();
  }

  /** Forces all currently mounted bank canvases to redraw (e.g. after resize). */
  redrawVisible(): void {
    this.gridEl
      .querySelectorAll<HTMLCanvasElement>('canvas[data-mini-word]')
      .forEach((cv) => {
        const entry = WORD_BY_ID.get(Number(cv.dataset.miniWord));
        if (entry && this.renderedCanvases.has(cv)) {
          renderWordDrawing(cv, entry, 0, 0);
        }
      });
  }

  applyFilter(opts: BankFilterOptions): {
    shownCount: number;
    totalCount: number;
    sampleWords: string[];
  } {
    if (opts.query !== undefined) this.searchInput.value = opts.query;
    if (opts.tier !== undefined) this.tierSelect.value = opts.tier;
    if (opts.group !== undefined && this.groupSelect) {
      this.groupSelect.value = this.engine.resolveGroupId(opts.group);
    }
    if (opts.status !== undefined) this.statusSelect.value = opts.status;
    if (opts.hideMeanings !== undefined) {
      this.engine.state.bankHide = opts.hideMeanings;
      this.hideCheckbox.checked = opts.hideMeanings;
    }
    const list = this.engine.filterBankEntries({
      query: this.searchInput.value,
      tier: this.tierSelect.value as 'all' | '1' | '2' | '3',
      group: this.groupSelect?.value ?? 'all',
      status: this.statusSelect.value as BankStatusFilter,
    });
    return {
      shownCount: list.length,
      totalCount: WORDS.length,
      sampleWords: list.slice(0, 8).map((w) => w.word),
    };
  }

  dispose(): void {
    this.observer?.disconnect();
    this.observer = null;
  }
}
