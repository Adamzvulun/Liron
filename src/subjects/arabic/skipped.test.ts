import { describe, expect, it } from 'vitest';
import type { SubjectApi } from '../../core/subject.ts';
import { reportWords, type WordAnswer } from './core/report.ts';
import { reportSession, type Answer } from './lesson/report.ts';
import type { HearSentence } from './echo/hear.ts';
import type { SoundPair } from './echo/pairs.ts';
import { reportHear, reportRound } from './echo/report.ts';
import { coffeeEvents, setPassed } from './phrases/sets.ts';
import {
  applyOnly,
  applySession,
  applyWordSession,
  enoughAnswered,
  parseProgress,
} from './progress.ts';
import { spellEvents } from './write/spell.ts';

const p = parseProgress(null);

// A question whose recording couldn't play is skipped: it counts neither way (#1373).
describe('a round with skipped questions', () => {
  it('keeps the pass as it was when fewer than half were answered', () => {
    expect(enoughAnswered(1, 12)).toBe(false);
    expect(enoughAnswered(6, 12)).toBe(true);
    const lesson = applySession(p, 1, ['x'], '2026-01-01', false);
    expect(lesson.next.streak).toBe(p.streak);
    expect(lesson.next.sessions).toBe(1);
    const words = applyWordSession(p, 1, ['w'], 9, '2026-01-01', true, false);
    expect(words.next.words.streak).toBe(p.words.streak);
    expect(words.next.words.met).toContain('w');
  });

  it('completes no road step: not listen-only, read-only or the word path', () => {
    const words = applyWordSession(p, 1, ['w'], 9, '2026-01-01', true, false);
    expect(words.next.words.sessions).toBe(0);
    expect(applyOnly(p, 'listen', false).only.listen).toBe(0);
    expect(applyOnly(p, 'read', false).only.read).toBe(0);
    expect(applyOnly(p, 'listen', true).only.listen).toBe(1);
    expect(applyOnly(p, 'read', true).only.read).toBe(1);
  });

  it('passes a coffee set on the phrases asked, not on the skipped ones', () => {
    const phrases = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    expect(setPassed(phrases, ['a', 'b', 'c'], ['d'])).toBe(true);
    expect(setPassed(phrases, ['a'], ['b', 'c', 'd'])).toBe(false);
    expect(setPassed(phrases, [], ['a', 'b', 'c', 'd'])).toBe(false);
  });
});

describe('the events of a round with more than half skipped', () => {
  const at = new Date('2026-01-01T10:00:00Z');
  const sent = async (send: (api: SubjectApi) => Promise<void>) => {
    const saved: { events?: readonly { kind: string }[] }[] = [];
    await send({ saveSession: (s: object) => void saved.push(s) } as unknown as SubjectApi);
    return saved[0]?.events?.map((e) => e.kind);
  };
  const word = { itemId: 'w', deck: 'd' };
  const answer = { question: { kind: 'listen', word }, right: true } as unknown as WordAnswer;

  it('has no letters-session or letters-90', async () => {
    const one: Answer = { kind: 'read', wordId: 'w', letters: ['beh'], right: true };
    expect(await sent((api) => reportSession(api, p, [one], 0, 60, at, false))).toEqual([]);
  });

  it('has no word-session or word-90', async () => {
    expect(await sent((api) => reportWords(api, p, [answer], false, 60, at, false))).toEqual([]);
  });

  it('has no coffee', () => {
    expect(coffeeEvents(false)).toEqual([]);
    expect(coffeeEvents(true)).toEqual([{ kind: 'coffee' }]);
  });

  it('has no pairs-round, and keeps a pair that was heard', async () => {
    const heard = { id: 'hah-heh' } as SoundPair;
    expect(await sent((api) => reportRound(api, p, [], null, 60, at, false))).toEqual([]);
    expect(await sent((api) => reportRound(api, p, [], heard, 60, at, false))).toEqual([
      'heard-hah-heh',
    ]);
  });

  it('has no hear-round or hear-90', async () => {
    const one = { sentence: { itemId: 'h' } as HearSentence, meaning: true, order: true };
    expect(await sent((api) => reportHear(api, [one], 60, at, 4))).toEqual([]);
    expect(await sent((api) => reportHear(api, [one], 60, at, 2))).toEqual([
      'hear-round',
      'hear-90',
    ]);
  });

  it('has no spell-round or spell-90', () => {
    expect(spellEvents(1, false)).toEqual([]);
  });
});
