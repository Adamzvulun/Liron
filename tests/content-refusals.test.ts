// The road and the questline refuse broken content as they load (#1428).
import { afterEach, describe, expect, it, vi } from 'vitest';

type Item = { id: string; type: string; data: Record<string, unknown> };

/** `[module, content file, item type, field, a value it refuses]` */
const ROWS: [string, string, string, string, unknown][] = [];
const rows = (module: string, content: string, type: string, bad: Record<string, unknown[]>) => {
  for (const [field, values] of Object.entries(bad))
    for (const v of values) ROWS.push([module, content, type, field, v]);
};
const whole = [0, 1.5, '1', undefined];
const text = [1, undefined];
const trial = [{}, { name: 'n', text: 't', words: 1, chars: 1, accuracy: 1.1, xp: 1 }];

const ar = '../src/subjects/arabic';
const mo = '../src/subjects/morse';
const AQ = '../content/arabic/questline.json';
const MQ = '../content/morse/questline.json';
const AR = '../content/arabic/road.json';
const MR = '../content/morse/road.json';

rows(`${ar}/questline.ts`, AQ, 'chapter', {
  questline: text,
  number: whole,
  title: text,
  lessons: whole,
  intro: text,
  trial,
  outro: text,
});
rows(`${ar}/questline.ts`, AQ, 'milestone', { lesson: whole, text });
rows(`${ar}/questline.ts`, AQ, 'regular', {
  number: [1, 2.5],
  wordChapter: whole,
  title: text,
  who: text,
  intro: text,
  milestones: [
    ['a', 'b'],
    ['a', 'b', 'c', 'd'],
  ],
  trial,
  outro: text,
  she: ['yes'],
});
rows(`${mo}/questline.ts`, MQ, 'chapter', {
  questline: text,
  number: whole,
  title: text,
  letters: [[], [1]],
  intro: text,
  trial,
  outro: text,
});
rows(`${ar}/road.ts`, AR, 'road-step', {
  chapter: whole,
  kind: ['x'],
  door: ['x'],
  title: ['', ...text],
  invite: ['', ...text],
  beat: [1],
  needs: ['x'],
});
rows(`${ar}/road.ts`, AR, 'road-lesson', { lesson: whole });
rows(`${ar}/road.ts`, AR, 'road-chapters', { from: [1, 2.5], to: [1, 2.5] });
rows(`${mo}/road.ts`, MR, 'road-chapter', {
  number: whole,
  title: ['', ...text],
  intro: [1],
  outro: [1],
});
rows(`${mo}/road.ts`, MR, 'road-step', {
  chapter: whole,
  kind: ['x'],
  door: ['x'],
  title: ['', ...text],
  invite: ['', ...text],
  beat: [1],
});
rows(`${mo}/road.ts`, MR, 'road-lamps', { chapter: whole, chars: [[1]] });
rows(`${mo}/road.ts`, MR, 'road-trial', { chapter: whole });

afterEach(() => {
  vi.doUnmock(AQ);
  vi.doUnmock(MQ);
  vi.doUnmock(AR);
  vi.doUnmock(MR);
});

describe('broken content is refused', () => {
  it.each(ROWS)('%s: %s %s %s = %j', async (module, content, type, field, value) => {
    vi.resetModules();
    const pack = structuredClone(
      (await vi.importActual<{ default: { items: Item[] } }>(content)).default,
    );
    const item = pack.items.find((i) => i.type === type);
    expect(item).toBeDefined();
    if (item) item.data[field] = value;
    vi.doMock(content, () => ({ default: pack }));
    // zod's own refusal (it names the field), not a later check by hand.
    await expect(import(/* @vite-ignore */ module)).rejects.toThrow(`"${field}"`);
  });
});
