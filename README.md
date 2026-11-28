# Vocab Sketchbook

Hand-drawn vocabulary quiz game built with Vite, TypeScript, and an interactive **`@google/adk`** (`LlmAgent` + `Runner.runLive`) live voice tutor.

## Features

-   **1,182 curated SAT vocabulary words** across 3 levels (Core, Intermediate,
    Advanced) and 32 thematic word groups, each word with an animated hand-drawn
    Canvas illustration. Counts in the UI are computed dynamically from
    `src/words.ts`.
-   **Four ways to play:** Sketch Quiz, Fill Blank, Spell It and Voice Tutor,
    plus a searchable Word List filterable by level, group, and mastery status.
    Everything except Voice Tutor works offline without an API key.
-   **Bite-sized sets, "Know it", and mistake retries:** Practice runs in
    10-word sets. Words you mark **Know it** (from the card, Word List, keyboard
    `K`, or voice) drop out of review and future sets (with one-tap Undo). Words
    you miss automatically come back a few cards later in the same set with a
    **Try again** badge.
- **Voice Tutor (ADK live mode, bring your own key):**
    -   Paste your own Gemini API key (kept in memory by default, or optionally
        in `sessionStorage` for the current tab; never written to `localStorage`
        or save codes).
    -   The tutor asks what each word means aloud, listens through your
        microphone (with barge-in), gives hints on request, grades spoken
        answers, and can drive the game by voice (next/previous word, shuffle,
        redraw, save, mark known, show/pick choices, switch modes, levels, and
        thematic word groups, theme, sound, new run, word-list search).
    -   The tutor docks in a side panel to the right of the card on wide screens
        and stacks above it on narrow ones.
- **Simple by default:** one card, one main button. Secondary controls live behind menus:
    -   the score chip opens high score, mastery progress and "Start a new run";
    -   the settings menu holds sound, dark mode and the keyboard shortcuts;
    -   the "Level" and "Group" menus pick which difficulty tier and thematic
        SAT word group to practice;
    -   the card's "more" menu holds redraw and shuffle;
    -   tutor settings (API key, voice, model) and "Backup & reset progress"
        stay collapsed until opened.

## Files

- `index.html` — page markup (top bar, quiz card, word list, tutor side panel and the `#a2ui-surface-root` mount for future `@a2ui/lit` surfaces); no inline styles
- `src/styles.css` — sketchbook theme, light/dark tokens, layout, menus, reduced-motion rules
- `src/types.ts` — shared TypeScript models (`WordEntry`, `GameState`, `GameSnapshot`, `GameController`)
-   `src/words.ts` — 1,182 curated SAT words (`WORDS`), 32 thematic groups
    (`WORD_GROUPS`), and lookup maps (`WORD_BY_ID`, `WORD_GROUP_BY_ID`)
- `src/encoding.ts` — UTF-8 / base64 helpers (`TextEncoder`/`TextDecoder`, chunked byte encoding)
- `src/storage.ts` — validated `localStorage` & save-code persistence (`sanitizeStats`, `mergeSaveCode`) and dynamic word counts
- `src/quiz_engine.ts` — pure quiz state machine, deck partitioning, scoring, and word-list filtering
- `src/drawings/` — procedural Canvas sketch engine (`sketch_pad.ts`), scene drawers (`scenes.ts`), word mappings (`word_scenes.ts`), and `renderWordDrawing` (`index.ts`)
- `src/audio.ts` — Web Audio SFX synth and 16 kHz mic capture / 24 kHz PCM playback engine with barge-in
- `src/dom.ts` — DOM-only element helpers (`makeEl`, `requireEl`)
- `src/ui/` — browser views (`card_view.ts`, `bank_view.ts` with `IntersectionObserver` lazy canvas rendering, `menus.ts` popover menus, `confetti.ts`, `text_fragments.ts`)
- `src/game.ts` — browser game controller wiring `QuizEngine`, views, audio, and keyboard shortcuts
- `src/agent/tools.ts` — ADK `FunctionTool` definitions exposing quiz and UI controls to the voice agent
- `src/agent/tutor.ts` — `VocabLiveTutor` using `@google/adk` (`Gemini`, `LlmAgent`, `InMemoryRunner.runLive` with context compression and session resumption, `LiveRequestQueue`, default `gemini-3.8-live`)
- `src/a2ui_slot.ts` — mount adapter ready for `@a2ui/lit` generative UI surfaces
- `src/main.ts` — app bootstrap and tutor panel wiring
- `tests/` — Vitest unit tests (`words_and_drawings`, `storage`, `quiz_engine`, `audio`, `tutor`)

## Local Development, Tests & GitHub Pages

```bash
npm install
npm test         # Vitest unit tests
npm run dev      # http://localhost:5173 (HTTPS or localhost is required for microphone access)
npm run build    # tsc --noEmit && vite build -> dist/
```
Deploy `dist/` to GitHub Pages (with `base: './'` already configured in `vite.config.ts`).
