// What a saved progress row reads as, field by field: a broken one falls back on its own (#1428).
import { describe, expect, it } from 'vitest';
import {
  NEW_PROGRESS as ARABIC,
  parseProgress as arabic,
} from '../src/subjects/arabic/progress.ts';
import {
  NEW_PROGRESS as MORSE,
  parseProgress as morse,
} from '../src/subjects/morse/lesson/progress.ts';

type Obj = Record<string, unknown>;
/** `[path, a value that is kept, …values that fall back to the fresh one]` */
type Row = [string, unknown, ...unknown[]];

const many = (n: number, v: unknown = 'x') => Array.from({ length: n }, () => v);
const tip = { id: 'a'.repeat(40), said: 's'.repeat(160), better: 'b', why: 'w'.repeat(140) };
const count: unknown[] = [-1, 1.5, '1', null, Infinity, 2 ** 53];
const list: unknown[] = ['x', [1], null];
const flag: unknown[] = ['true', 1, null];

const ARABIC_ROWS: Row[] = [
  ['lesson', 2, 0, 99, 1.5, '2'],
  ['streak', 2, 3, ...count],
  ['passDay', '2026-01-01', 1],
  ['met', ['a'], ...list],
  ['done', true, ...flag],
  ['sessions', 4, ...count],
  ['guest', true, ...flag],
  ['phraseSet', 3, 0, 1.5],
  ['phrasesMet', ['a'], ...list],
  ['knownChoices', 'latin', 'x', null],
  ['written', ['a'], ...list],
  ['ranks', ['a'], ...list],
  ['finale', true, ...flag],
  ['spelled', 4, ...count],
  ['only.listen', 2, ...count],
  ['only.read', 2, ...count],
  ['words.chapter', 7, 0, 1.5],
  ['words.streak', 2, 3, -1],
  ['words.passDay', 'd', 1],
  ['words.met', ['a'], ...list],
  ['words.done', true, ...flag],
  ['words.sessions', 4, ...count],
  ['words.cards', ['a'], ...list],
  ['words.trials', [2], ['2'], [1.5], null],
  ['echo.heard', ['a'], ...list],
  ['echo.streak', 4, ...count],
  ['echo.rounds', 4, ...count],
  ['echo.shadowed', 4, ...count],
  ['chat.name', 'n'.repeat(24), 'n'.repeat(25), 1],
  ['chat.told', { '2': many(3, 't'.repeat(160)) }, { '2': many(4) }, { '2': ['t'.repeat(161)] }],
  ['chat.chats', 4, ...count],
  ['chat.best', 99, 100, -1],
  ['chat.met', { '2': 1 }, { '2': -1 }, []],
  ['chat.hebrew', false, 'no'],
  [
    'chat.tips',
    [tip],
    many(31, tip),
    [{ ...tip, id: 'a'.repeat(41) }],
    [{ ...tip, said: 's'.repeat(161) }],
    [{ ...tip, why: 'w'.repeat(141) }],
    [{ id: 'a' }],
  ],
];

const MORSE_ROWS: Row[] = [
  ['unlocked', 5, 1, 99, 2.5],
  ['effWpm', 6.5, 5, 36, '12'],
  ['charWpm', 35, 17, 36, 20.5],
  ['override', 30, 17, 31, 20.5],
  ['rungs', [22, 35], [21], [36], null],
  ['ladderDays', ['2026-01-01', '2026-01-02'], ['1-1-2026'], many(3, '2026-01-01')],
  ['recent', many(20, 1), many(21, 1), [1.1], [-0.1]],
  ['met', ['K'], ...list],
  ['accuracy', { K: 0.5 }, { K: 2 }, []],
  ['lastRunAt', 'then', 1],
  ['runs', 4, ...count],
  ['trials', [1], [0], [1.5]],
  ['ranks', ['a'], ...list],
  ['rankTrials', ['a'], ...list],
  ['prosigns', ['a'], ...list],
  ['recognition.best', 4, ...count],
  ['recognition.rounds', 4, ...count],
  ['recognition.avgMs', { K: 0 }, { K: -1 }, { K: '1' }],
  ['sending.drills', 4, ...count],
  ['sending.ditMs', 20, 19, 401],
  ['sending.fastest', 400, 19, 401],
  ['words.rounds', 4, ...count],
  ['words.best', 4, ...count],
  ['rush.runs', 4, ...count],
  ['rush.best', 4, ...count],
  ['rush.topWpm', 4, ...count],
  ['radio.call', 'K1AB', 'k1ab', ''],
  ['radio.name', 'ABCDEFGH', 'ABCDEFGHI', 'A1'],
  ['radio.qth', 'ABCDEFGHIJ', 'ABCDEFGHIJK', 'A1'],
  ['radio.contacts', 4, ...count],
  ['radio.cleanFast', true, ...flag],
  [
    'radio.log',
    many(100, { op: 'a', day: 'd', ok: true }),
    many(101, { op: 'a', day: 'd', ok: true }),
    [{ op: 'a' }],
  ],
  ['radio.notes', { a: many(3, 'n'.repeat(80)) }, { a: many(4) }, { a: ['n'.repeat(81)] }],
  ['radio.told', { a: many(3, 'n'.repeat(60)) }, { a: many(4) }, { a: ['n'.repeat(61)] }],
];

const at = (o: unknown, path: string) =>
  path.split('.').reduce((v, k) => (v as Obj | undefined)?.[k], o);
const save = (path: string, v: unknown) =>
  path.split('.').reduceRight((inner, k) => ({ [k]: inner }), v) as Obj;

describe.each([
  ['Arabic', arabic, ARABIC, ARABIC_ROWS],
  ['Morse', morse, MORSE, MORSE_ROWS],
] as const)('%s saved progress', (_, parse, fresh, rows) => {
  it.each(rows)('%s keeps a good value and drops a bad one', (path, good, ...bad) => {
    expect(at(parse(save(path, good)), path)).toEqual(good);
    for (const v of bad) expect(at(parse(save(path, v)), path), String(v)).toEqual(at(fresh, path));
  });

  it('reads nothing, a non-object and unknown keys as a fresh start', () => {
    for (const v of [null, undefined, {}, 'x', 5, [], { nope: 1 }]) expect(parse(v)).toEqual(fresh);
  });
});

describe('a broken group', () => {
  it('falls back whole, and leaves the rest', () => {
    const a = arabic({ lesson: 3, words: 5, chat: 'x', only: null, echo: [] });
    expect(a).toEqual({ ...ARABIC, lesson: 3 });
    const m = morse({ runs: 3, radio: 5, sending: 'x', words: null, rush: [], recognition: 1 });
    expect(m).toEqual({ ...MORSE, runs: 3 });
  });

  it('moves a path finished at chapter 113 on to 114', () => {
    expect(arabic({ words: { done: true, chapter: 113 } }).words).toMatchObject({
      done: false,
      chapter: 114,
    });
  });
});
