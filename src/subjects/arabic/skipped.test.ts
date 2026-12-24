import { describe, expect, it } from 'vitest';
import type { SubjectApi } from '../../core/subject.ts';
import { reportWords, type WordAnswer } from './core/report.ts';
import { reportSession, type Answer } from './lesson/report.ts';
import { setPassed } from './phrases/sets.ts';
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

  it('has no spell-round or spell-90', () => {
    expect(spellEvents(1, false)).toEqual([]);
  });
});
