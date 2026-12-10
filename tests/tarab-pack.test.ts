import { describe, expect, it } from 'vitest';
import { parseCsv, toSongs } from '../scripts/tarab/pack.ts';

describe('parseCsv', () => {
  it('reads quoted commas, doubled quotes and newlines inside quotes', () => {
    expect(parseCsv('a,b,c\n1,"x, y","say ""hi"""\r\n"two\nlines",,z\n')).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
      ['two\nlines', '', 'z'],
    ]);
  });

  it('keeps a last row with no newline, and refuses an unclosed quote', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(() => parseCsv('a\n"open')).toThrow(/quoted/);
  });
});

describe('toSongs', () => {
  const head = ['art_id', 'artist_name', 'art_title', 'verse_order', 'verse_lyrics'];
  it('groups by song and orders the verses, dropping empty ones', () => {
    expect(
      toSongs([
        head,
        ['1.0', 'A', 'T', '2', 'two'],
        ['1.0', 'A', 'T', '1', 'one'],
        ['2.0', 'B', 'U', '1', ' '],
        ['1.0', 'A', 'T', '10', 'ten'],
      ]),
    ).toEqual([{ a: 'A', t: 'T', v: ['one', 'two', 'ten'] }]);
  });
  it('throws when a column is missing', () => {
    expect(() => toSongs([['art_id']])).toThrow(/artist_name/);
  });
});
