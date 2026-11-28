import {describe, expect, it} from 'vitest';
import {
  DEFAULT_SET_SIZE,
  QuizEngine,
  type EngineEvent,
} from '../src/quiz_engine.ts';
import {WORDS} from '../src/words.ts';

describe('QuizEngine', () => {
  it('builds a study set of up to DEFAULT_SET_SIZE and excludes already-known words', () => {
    const engine = new QuizEngine();
    engine.state.stats.words = Object.fromEntries(
      WORDS.map((w) => [
        w.id,
        {
          seen: 1,
          correct: 1,
          wrong: 0,
          streak: 1,
          bookmarked: false,
          known: false,
        },
      ]),
    );

    const snap = engine.buildDeck('all');

    expect(snap.deckLength).toBe(DEFAULT_SET_SIZE);
    expect(engine.state.stage).toBe('choosing');
    expect(engine.state.options.length).toBe(4);

    const fullEngine = new QuizEngine({setSize: WORDS.length});
    fullEngine.state.stats.words = Object.fromEntries(
      WORDS.map((w) => [
        w.id,
        {
          seen: 1,
          correct: 1,
          wrong: 0,
          streak: 1,
          bookmarked: false,
          known: w.id === WORDS[0].id,
        },
      ]),
    );
    const filteredSnap = fullEngine.buildDeck('all');
    expect(filteredSnap.deckLength).toBe(WORDS.length - 1);
    expect(fullEngine.state.deck.some((w) => w.id === WORDS[0].id)).toBe(false);
  });

  it('marks a word as known, removes it from review and set, and supports undo', () => {
    const engine = new QuizEngine({setSize: 5});
    engine.buildDeck('all');
    const first = engine.state.deck[0];
    const second = engine.state.deck[1];

    // Star the word first to ensure marking known clears review status too.
    engine.toggleBookmark(true);
    expect(engine.needsReview(first.id)).toBe(true);

    const afterKnown = engine.markCurrentKnown(true);
    expect(engine.getStat(first.id).known).toBe(true);
    expect(engine.getStat(first.id).bookmarked).toBe(false);
    expect(engine.needsReview(first.id)).toBe(false);
    expect(engine.isMastered(first.id)).toBe(true);
    expect(afterKnown.deckLength).toBe(4);
    expect(afterKnown.currentWord?.id).toBe(second.id);
    expect(engine.state.lastKnownUndo?.word.id).toBe(first.id);

    // Undo restores the word, its bookmark, and the set cleanly.
    const afterUndo = engine.undoMarkKnown();
    expect(engine.getStat(first.id).known).toBe(false);
    expect(engine.getStat(first.id).bookmarked).toBe(true);
    expect(engine.needsReview(first.id)).toBe(true);
    expect(afterUndo.deckLength).toBe(5);
    expect(afterUndo.currentWord?.id).toBe(first.id);
    expect(engine.state.lastKnownUndo).toBeNull();
  });

  it('repeats a missed word later in the same set and marks it as a retry', () => {
    const engine = new QuizEngine({setSize: 5});
    engine.buildDeck('all');
    const missed = engine.state.deck[0];

    const res = engine.gradeSpokenAnswer(false, 'Not quite.');
    expect(res.ok).toBe(true);
    expect(res.repeatedInSet).toBe(true);
    expect(engine.state.deck.length).toBe(6);
    expect(engine.state.deck[3].id).toBe(missed.id);
    expect(engine.needsReview(missed.id)).toBe(true);

    // Advance 3 cards to reach the repeated copy.
    engine.stepCard(1);
    engine.stepCard(1);
    const retrySnap = engine.stepCard(1);
    expect(retrySnap.currentWord?.id).toBe(missed.id);
    expect(retrySnap.currentWord?.isRetry).toBe(true);

    // Marking it known on the retry clears review and removes it from the set.
    engine.markCurrentKnown(true);
    expect(engine.needsReview(missed.id)).toBe(false);
    expect(engine.isMastered(missed.id)).toBe(true);
  });

  it('completes a set at the end and handles levels where every word is already known', () => {
    const engine = new QuizEngine({setSize: 2});
    engine.buildDeck('1');
    engine.gradeSpokenAnswer(true, 'Good!');
    engine.stepCard(1);
    engine.gradeSpokenAnswer(true, 'Great!');
    const doneSnap = engine.stepCard(1);

    expect(doneSnap.setComplete).toBe(true);
    expect(doneSnap.currentWord).toBeNull();

    // Mark every Tier 1 word known -> tierAllKnown state unless includeKnown is requested.
    for (const w of WORDS.filter((item) => item.tier === 1)) {
      engine.setKnownById(w.id, true);
    }
    const emptyTier = engine.buildDeck('1');
    expect(emptyTier.tierAllKnown).toBe(true);
    expect(emptyTier.deckLength).toBe(0);

    const practiceAnyway = engine.buildDeck('1', 'all', {includeKnown: true});
    expect(practiceAnyway.tierAllKnown).toBe(false);
    expect(practiceAnyway.deckLength).toBe(2);
  });

  it('goes back to words still to learn after the review list is cleared', () => {
    const engine = new QuizEngine({setSize: 3});
    engine.setKnownById(WORDS[1].id, true);
    engine.toggleBookmarkById(WORDS[0].id, true);
    engine.buildDeck('review');
    expect(engine.state.deck.map((w) => w.id)).toEqual([WORDS[0].id]);

    engine.markCurrentKnown(true);
    expect(engine.state.setComplete).toBe(true);
    expect(engine.countReview()).toBe(0);

    const next = engine.startNextSet();

    expect(next.tier).toBe('all');
    expect(next.deckLength).toBe(3);
    expect(engine.state.deck.some((w) => engine.isMastered(w.id))).toBe(false);
  });

  it('completes the set when the last remaining card is marked known from the Word List', () => {
    const engine = new QuizEngine({setSize: 3});
    engine.buildDeck('all');
    const upcoming = engine.state.deck[2];

    // Marking a later card leaves the current card alone.
    const first = engine.state.deck[0];
    const afterUpcoming = engine.setKnownById(upcoming.id, true);
    expect(afterUpcoming.currentWord?.id).toBe(first.id);
    expect(afterUpcoming.deckLength).toBe(2);
    expect(engine.state.setComplete).toBe(false);

    engine.gradeSpokenAnswer(true, 'Good!');
    engine.stepCard(1);
    const last = engine.state.deck[1];
    const done = engine.setKnownById(last.id, true);

    // The graded first card is not shown again; the set ends instead.
    expect(done.setComplete).toBe(true);
    expect(done.currentWord).toBeNull();
    expect(engine.state.setKnownCount).toBe(2);
  });

  it('updates score, streak, mastery, and bookmark status during grading', () => {
    const events: EngineEvent[] = [];
    const engine = new QuizEngine({onEvent: (ev) => events.push(ev)});
    engine.buildDeck('all');
    const first = engine.state.deck[0];

    engine.revealChoices();
    const correctIdx = engine.state.options.findIndex((o) => o.id === first.id);
    expect(correctIdx).toBeGreaterThanOrEqual(0);

    const {graded} = engine.chooseOption(correctIdx);
    expect(graded).toBe(true);
    expect(engine.state.score).toBe(100);
    expect(engine.state.streak).toBe(1);
    expect(events.some((e) => e.kind === 'persist')).toBe(true);

    engine.stepCard(1);
    const second = engine.state.deck[1];
    const spoken = engine.gradeSpokenAnswer(
      true,
      'Spot on!',
      'clear explanation',
    );
    expect(spoken.ok).toBe(true);
    expect(spoken.pointsAwarded).toBe(125);
    expect(engine.state.score).toBe(225);

    const duplicate = engine.gradeSpokenAnswer(true, 'Duplicate');
    expect(duplicate.ok).toBe(false);

    engine.toggleBookmark(true);
    expect(engine.getStat(second.id).bookmarked).toBe(true);
  });

  it('handles startNewRun, filterBankEntries, and empty-deck snapshot safely', () => {
    const engine = new QuizEngine();
    engine.buildDeck('all');
    engine.gradeSpokenAnswer(true, 'Good');

    const resetSnap = engine.startNewRun();
    expect(resetSnap.score).toBe(0);
    expect(resetSnap.streak).toBe(0);
    expect(resetSnap.highScore).toBe(100);

    const found = engine.filterBankEntries({query: 'abundant', tier: '1'});
    expect(found.some((w) => w.word === 'abundant')).toBe(true);

    engine.state.deck = [];
    const emptySnap = engine.getSnapshot();
    expect(emptySnap.cardPosition).toBe(0);
    expect(emptySnap.currentWord).toBeNull();
  });

  it('restores a saved sound preference without emitting events', () => {
    const events: EngineEvent[] = [];
    const engine = new QuizEngine({onEvent: (ev) => events.push(ev)});

    engine.restoreSound(false);

    expect(engine.isSoundEnabled).toBe(false);
    expect(events).toEqual([]);

    engine.setSound(true);

    expect(engine.isSoundEnabled).toBe(true);
    expect(events.map((ev) => ev.kind)).toEqual(['persist', 'sound']);
  });

  it('filters decks and word bank by thematic word group', () => {
    // A set large enough to hold the whole group, so the deck can be compared with the bank.
    const engine = new QuizEngine({setSize: WORDS.length});
    const snap = engine.setGroup('abundance-scarcity');

    expect(snap.group).toBe('abundance-scarcity');
    expect(snap.groupName).toBe('Abundance & Scarcity');
    expect(snap.deckLength).toBeGreaterThan(0);
    expect(
      engine.state.deck.every((w) => w.group === 'abundance-scarcity'),
    ).toBe(true);

    // Resolves natural group names and partial strings for voice commands.
    expect(engine.resolveGroupId('Wealth & Poverty')).toBe('wealth-poverty');
    expect(engine.resolveGroupId('speech')).toBe('speech-expression');
    expect(engine.resolveGroupId('nonexistent-group')).toBe('all');

    const bank = engine.filterBankEntries({group: 'abundance-scarcity'});
    expect(bank.length).toBe(snap.deckLength);
    expect(bank.every((w) => w.group === 'abundance-scarcity')).toBe(true);

    engine.resetProgress();
    expect(engine.state.group).toBe('all');
  });

  it('keeps sets, remaining counts, and the next set inside the active word group', () => {
    const engine = new QuizEngine({setSize: 3});
    const groupId = 'abundance-scarcity';
    const groupWords = WORDS.filter((w) => w.group === groupId);
    engine.setGroup(groupId);
    expect(engine.state.deck.length).toBe(3);
    expect(engine.countRemainingInTier('all')).toBe(groupWords.length);

    engine.markCurrentKnown();
    expect(engine.countRemainingInTier('all')).toBe(groupWords.length - 1);
    expect(engine.countRemainingInTier('all', 'all')).toBe(WORDS.length - 1);

    const next = engine.startNextSet();
    expect(next.group).toBe(groupId);
    expect(engine.state.deck.every((w) => w.group === groupId)).toBe(true);
    expect(engine.state.deck.some((w) => engine.getStat(w.id).known)).toBe(
      false,
    );

    // Knowing every word of one group empties that group only.
    for (const w of groupWords) {
      engine.setKnownById(w.id, true);
    }
    const emptyGroup = engine.buildDeck('all', groupId);
    expect(emptyGroup.tierAllKnown).toBe(true);
    expect(emptyGroup.group).toBe(groupId);
    expect(engine.startNextSet().deckLength).toBe(3);
    expect(engine.buildDeck('all', 'all').tierAllKnown).toBe(false);
  });

  it('curates custom decks by tier/topSat/group and never repeats known or mastered words', () => {
    const engine = new QuizEngine();
    const hardWords = WORDS.filter((w) => w.tier === 3);
    // Mark half the hard words as known or mastered.
    for (const w of hardWords.slice(0, 20)) {
      engine.setKnownById(w.id, true);
    }
    const snap = engine.buildCustomDeck({tiers: [3], limit: 12});
    expect(snap.deckLength).toBe(12);
    expect(engine.state.deck.every((w) => w.tier === 3)).toBe(true);
    expect(engine.state.deck.some((w) => engine.isMastered(w.id))).toBe(false);

    const topSat = engine.buildCustomDeck({topSat: true, limit: 8});
    expect(topSat.deckLength).toBe(8);
    expect(engine.state.deck.every((w) => w.id <= 250 || w.tier === 1)).toBe(
      true,
    );

    const jumped = engine.jumpToWord('ubiquitous');
    expect(jumped?.currentWord?.word).toBe('ubiquitous');
  });
});
