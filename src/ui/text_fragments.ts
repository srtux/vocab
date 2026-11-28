import { makeEl } from "../dom.ts";
import type { WordEntry } from "../types.ts";

function escRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildExampleFragment(
  entry: WordEntry,
  makeSlot: (matchedText: string) => HTMLElement
): DocumentFragment {
  const frag = document.createDocumentFragment();
  const match = entry.example.match(new RegExp("\\b" + escRe(entry.word) + "\\b", "i"));
  if (!match || match.index === undefined) {
    frag.append(entry.example);
    return frag;
  }
  frag.append(
    entry.example.slice(0, match.index),
    makeSlot(match[0]),
    entry.example.slice(match.index + match[0].length)
  );
  return frag;
}

/** Builds a DocumentFragment highlighting the target word inside its example sentence. */
export function highlightedExample(entry: WordEntry): DocumentFragment {
  return buildExampleFragment(entry, (matched) =>
    makeEl("span", { className: "marker-highlight", text: matched })
  );
}

/** Builds a DocumentFragment with a blank placeholder where the target word goes. */
export function blankedExample(entry: WordEntry): DocumentFragment {
  return buildExampleFragment(entry, () =>
    makeEl("span", {
      className: "blank-slot",
      text: "______",
      attrs: { "aria-label": "blank" }
    })
  );
}

/** Returns the CSS swatch class corresponding to a word's difficulty tier. */
export function tierSwatchClass(tier: number): string {
  if (tier === 1) return "swatch-mint";
  if (tier === 2) return "swatch-amber";
  return "swatch-plum";
}
