import { describe, expect, test } from 'vitest';
import { WELCOME, wayOn } from './words.ts';

describe('the welcome', () => {
  test('only the first step points at Nour, and it names them, the lamps and tapping them', () => {
    expect(WELCOME.lines.map((l) => l.point)).toEqual(['nour', 'compass', 'top-bar', 'places']);
    expect(WELCOME.lines[0]?.text).toMatch(/Nour.*lamps.*tap me/);
  });

  test('the button reads Show me around, then Next, then Got it', () => {
    const buttons = WELCOME.lines.map((_, at) => wayOn(WELCOME.lines, at, WELCOME));
    expect(buttons).toEqual(['Show me around', 'Next', 'Next', 'Got it']);
  });

  test('a single line, such as an introduction, has only the closing button', () => {
    expect(wayOn([{}], 0, { next: 'Next', done: 'Got it' })).toBe('Got it');
  });
});
