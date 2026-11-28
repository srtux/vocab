import {describe, expect, it} from 'vitest';
import {SCENES, WORD_SCENES} from '../src/drawings/index.ts';
import {getWordCounts} from '../src/storage.ts';
import {
  WORDS,
  WORD_BY_ID,
  WORD_GROUPS,
  WORD_GROUP_BY_ID,
} from '../src/words.ts';

describe('WORDS and drawing integrity', () => {
  it('contains 1,182 unique word IDs, unique word strings, and 32 word groups', () => {
    const ids = new Set(WORDS.map((w) => w.id));
    const names = new Set(WORDS.map((w) => w.word));

    expect(WORDS.length).toBe(1182);
    expect(ids.size).toBe(1182);
    expect(names.size).toBe(1182);
    expect(WORD_BY_ID.size).toBe(1182);
    expect(WORD_GROUPS.length).toBe(32);
    expect(WORD_GROUP_BY_ID.size).toBe(32);

    const groupSum = WORD_GROUPS.reduce((sum, g) => sum + g.count, 0);
    expect(groupSum).toBe(WORDS.length);
    for (const w of WORDS) {
      const group = WORD_GROUP_BY_ID.get(w.group);
      expect(group).toBeDefined();
      expect(group?.name).toBe(w.group_name);
    }
  });

  it('computes dynamic tier counts globally and per word group', () => {
    const counts = getWordCounts();

    expect(counts.total).toBe(WORDS.length);
    expect(counts.byTier[1] + counts.byTier[2] + counts.byTier[3]).toBe(
      counts.total,
    );
    expect(counts.byTier[1]).toBe(355);
    expect(counts.byTier[2]).toBe(525);
    expect(counts.byTier[3]).toBe(302);

    const firstGroup = WORD_GROUPS[0];
    const scoped = getWordCounts(firstGroup.id);
    expect(scoped.total).toBe(firstGroup.count);
    expect(scoped.byTier[1] + scoped.byTier[2] + scoped.byTier[3]).toBe(
      firstGroup.count,
    );
  });

  it('maps every word in WORDS to a valid drawing scene in SCENES', () => {
    const missingSpec: string[] = [];
    const unknownScene: string[] = [];

    for (const w of WORDS) {
      const spec = WORD_SCENES[w.word];
      if (!spec) {
        missingSpec.push(w.word);
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(SCENES, spec[0])) {
        unknownScene.push(`${w.word}:${spec[0]}`);
      }
    }

    expect(missingSpec).toEqual([]);
    expect(unknownScene).toEqual([]);
  });
});
