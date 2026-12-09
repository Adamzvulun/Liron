import { describe, expect, it } from 'vitest';
import { alignLines, edits, normalize, parseSynced } from '../scripts/song-score.ts';

describe('the songs eval scorer', () => {
  it('folds spelling variants and counts word edits', () => {
    expect(normalize('إنتَ مَدرسة؟')).toEqual(normalize('انت مدرسه'));
    expect(edits(['a', 'b', 'c'], ['a', 'x', 'c', 'd'])).toBe(2);
  });

  it('reads synced lines and drops empty ones', () => {
    expect(parseSynced('[00:01.50] يا ليل\n[00:04.00] \n[01:02.25] يا عين')).toEqual([
      { start: 1.5, ar: 'يا ليل' },
      { start: 62.25, ar: 'يا عين' },
    ]);
  });

  it('lines a repeated chorus up with its own repeat, in order', () => {
    const ref = [
      { start: 10, ar: 'يا ليل' },
      { start: 14, ar: 'يا عين' },
      { start: 70, ar: 'يا ليل' },
      { start: 74, ar: 'يا عين' },
    ];
    const heard = [
      { start: 10.2, ar: 'يا ليل' },
      { start: 14.1, ar: 'يا عين' },
      { start: 40, ar: 'كلام تاني' },
      { start: 70.3, ar: 'يا ليل' },
      { start: 74.2, ar: 'يا عين' },
    ];
    expect(alignLines(ref, heard)).toEqual([0, 1, 3, 4]);
  });

  it('gives both halves of a merged line the merged line', () => {
    const ref = [
      { start: 5, ar: 'بنية ويا بنية' },
      { start: 9, ar: 'غرامك شو سوى بية' },
      { start: 13, ar: 'اجت شلة بنات' },
    ];
    const heard = [
      { start: 5, ar: 'بنية ويا بنية غرامك شو سوى بية' },
      { start: 13, ar: 'اجت شلة بنات' },
    ];
    expect(alignLines(ref, heard)).toEqual([0, 0, 1]);
    expect(alignLines([], heard)).toEqual([]);
  });
});
