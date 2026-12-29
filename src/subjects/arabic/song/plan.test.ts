import { describe, expect, it } from 'vitest';
import { knownShare, lessonKnown, RETRY_SECONDS, stepNudge } from './plan.ts';

// Made-up lines only: no real lyrics live in git.
const LINES = [
  { start: 0, end: 2, ar: 'بيت كبير' },
  { start: 2, end: 4, ar: 'بيت جديد' },
];

describe('RETRY_SECONDS', () => {
  it('asks a paid call again after 30 s, then 1, 2, 4 and 8 minutes', () => {
    expect(RETRY_SECONDS).toEqual([30, 60, 120, 240, 480]);
  });
});

describe('knownShare', () => {
  it('counts distinct words, as a rounded percent', () => {
    expect(knownShare(LINES, new Set(['بيت']))).toBe(33); // 1 of بيت, كبير, جديد
    expect(knownShare(LINES, new Set(['بيت', 'كبير', 'جديد']))).toBe(100);
    expect(knownShare(LINES, new Set())).toBe(0);
    expect(knownShare([], new Set(['بيت']))).toBe(0);
  });
});

describe('stepNudge', () => {
  it('moves by half seconds and stays within -5 to 5', () => {
    expect(stepNudge(0, 0.5)).toBe(0.5);
    expect(stepNudge(0, -0.5)).toBe(-0.5);
    expect(stepNudge(5, 0.5)).toBe(5);
    expect(stepNudge(-5, -0.5)).toBe(-5);
  });
});

describe('lessonKnown', () => {
  it('gives the Arabic of the words in finished lessons only, and skips ids not in the deck', () => {
    const reviews = [
      { lesson: 1, words: [{ deck: 'a' }, { deck: 'gone' }] },
      { lesson: 2, words: [{ deck: 'b' }] },
    ];
    const arabic = new Map([
      ['a', 'بيت'],
      ['b', 'قمر'],
    ]);
    expect(lessonKnown(2, reviews, arabic)).toEqual(['بيت']);
    expect(lessonKnown(1, reviews, arabic)).toEqual([]);
    // The course done: the last lesson counts too.
    expect(lessonKnown(3, reviews, arabic)).toEqual(['بيت', 'قمر']);
  });
});
