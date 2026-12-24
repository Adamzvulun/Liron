import { describe, expect, it } from 'vitest';
import { setPassed } from './phrases/sets.ts';
import { applySession, applyWordSession, enoughAnswered, parseProgress } from './progress.ts';
import { spellAnswered } from './write/spell.ts';

// A question whose recording couldn't play is skipped: it counts neither way (#1373).
describe('a round with skipped questions', () => {
  const p = parseProgress(null);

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

  it('passes a coffee set on the phrases asked, not on the skipped ones', () => {
    const phrases = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    expect(setPassed(phrases, ['a', 'b', 'c'], ['d'])).toBe(true);
    expect(setPassed(phrases, ['a'], ['b', 'c', 'd'])).toBe(false);
    expect(setPassed(phrases, [], ['a', 'b', 'c', 'd'])).toBe(false);
  });

  it('leaves a skipped word out of what spelling saves', () => {
    expect(spellAnswered(['a', 'b', 'c'], [1, 'skip', null])).toEqual([
      { word: 'a', tries: 1 },
      { word: 'c', tries: null },
    ]);
  });
});
