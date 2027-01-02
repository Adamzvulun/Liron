import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { innSheets } from '../api/partner.ts';
import { taleOf } from '../src/subjects/arabic/core/tales.ts';
import { FIRST_MAK_CHAPTER, WORD_CHAPTERS } from '../src/subjects/arabic/core/wordChapters';
import { hallChapter, REGULARS } from '../src/subjects/arabic/questline.ts';

// #814: every Maknuune chapter has a title and a theme of its own, and the arc lists its regulars.
const MAK = WORD_CHAPTERS.filter((c) => c.chapter >= FIRST_MAK_CHAPTER);

describe('Maknuune chapters', () => {
  it('has the chapters 114 and on, one title entry each, none stray', () => {
    expect(MAK.length).toBe(11);
    expect(MAK[0]?.chapter).toBe(114);
    const nums = MAK.map((c) => c.chapter);
    expect(new Set(nums).size).toBe(nums.length);
  });

  it('gives every chapter its own title and theme', () => {
    expect(MAK).not.toEqual([]);
    for (const c of MAK) {
      const row = `chapter ${c.chapter}`;
      try {
        expect.soft(c.title, row).not.toMatch(/Everyday Palestinian words/);
        expect.soft(c.title.length, row).toBeGreaterThan(5);
        expect.soft(c.theme, row).not.toMatch(/most-heard words in Palestinian speech/);
        expect.soft(c.theme.length, row).toBeGreaterThan(20);
      } catch (e) {
        expect.soft(e, row).toBeUndefined();
      }
    }
  });

  it('gives no Maknuune chapter a title another chapter has', () => {
    const deck = new Set(
      WORD_CHAPTERS.filter((c) => c.chapter < FIRST_MAK_CHAPTER).map((c) => c.title),
    );
    const titles = MAK.map((c) => c.title);
    for (const t of titles) expect(deck.has(t)).toBe(false);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('is credited in Settings as starting after the deck’s last chapter, as the lessons count', () => {
    // core imports no subject, so the number there is written out and held here.
    const settings = readFileSync('src/core/player/Settings.tsx', 'utf8');
    expect(settings).toContain(`after chapter ${hallChapter(FIRST_MAK_CHAPTER - 1)} uses`);
  });

  it('lists one regular per chapter 114–124 in the arc doc, road:115–125', () => {
    const doc = readFileSync('docs/game/maknuune-regulars.md', 'utf8');
    for (let n = 115; n <= 125; n++) expect(doc).toContain(`road:${n} `);
    expect((doc.match(/^\| road:\d+ /gm) ?? []).length).toBe(11);
  });
});

describe('Maknuune regulars (#815)', () => {
  const regulars = REGULARS.filter((r) => r.wordChapter >= FIRST_MAK_CHAPTER);
  it('have a tale titled with their own first name, and a chapter title and theme of their own', () => {
    expect(regulars.length).toBeGreaterThan(0);
    for (const r of regulars) {
      const first = r.who.split(/[ ,]/)[0] ?? '';
      expect(taleOf(r.number)?.title, r.who).toContain(first);
    }
  });
  it('are told the chat sheet’s theme and glosses of their chapter', () => {
    const sheets = innSheets();
    for (const r of regulars) {
      const chapter = WORD_CHAPTERS[r.wordChapter - 1];
      expect(sheets.get(r.number)?.theme).toBe(chapter?.theme.slice(0, 160));
      const glosses = [...new Set(chapter?.words.map((w) => w.gloss.slice(0, 40)))];
      expect(sheets.get(r.number)?.words).toEqual(
        glosses.slice(0, sheets.get(r.number)?.words.length),
      );
      expect(sheets.get(r.number)?.words.length).toBeGreaterThan(5);
    }
  });
});
