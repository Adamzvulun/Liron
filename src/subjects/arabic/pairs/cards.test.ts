import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTable, STALL_MS } from '../../../core/pairs/table.ts';
import { ArabicText, FitWord } from '../ArabicText.tsx';
import { WORD_CHAPTERS } from '../core/coreWords.ts';
import { arabicPairs, fewLine, samplePair, shortMeaning } from './cards.tsx';
import type { GamePair } from './deal.ts';

const word: GamePair = {
  id: 'pcav:1',
  audio: 'deck/1.mp3',
  arabic: 'بَاب',
  latin: 'bāb',
  hebrew: 'בַּאבּ',
  meaning: 'door; gate; entrance; opening',
};

let heard: Fake[] = [];
class Fake extends EventTarget {
  paused = true;
  ended = false;
  volume = 1;
  /** The name of the error `play` is refused with, if it is. */
  static refuses = '';
  src: string;
  constructor(src: string) {
    super();
    this.src = src;
    heard.push(this);
  }
  play() {
    if (Fake.refuses) return Promise.reject(new DOMException('no', Fake.refuses));
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
}

const api = (url: () => Promise<string> = () => Promise.resolve('signed:1')) => ({
  mediaUrl: vi.fn(url),
  mediaUrls: vi.fn(() => Promise.resolve(new Map<string, string>())),
});
const pairOf = (a = api()) => {
  const [pair] = arabicPairs({ kind: 'words', pairs: [word] }, a);
  if (!pair) throw new Error('no pair');
  return pair;
};
/** Whether it has resolved or rejected, after what is queued has run. */
async function settled(p: Promise<void>) {
  let how = 'waiting';
  p.then(
    () => (how = 'ended'),
    () => (how = 'failed'),
  );
  await vi.advanceTimersByTimeAsync(0);
  return how;
}

beforeEach(() => {
  heard = [];
  Fake.refuses = '';
  vi.useFakeTimers();
  vi.stubGlobal('Audio', Fake);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('an Arabic card’s sound (#1914)', () => {
  it('resolves when the recording ends, not when it starts', async () => {
    const played = pairOf().play(new AbortController().signal);
    expect(await settled(played)).toBe('waiting');
    expect(heard).toMatchObject([{ src: 'signed:1', paused: false }]);
    heard[0]?.dispatchEvent(new Event('ended'));
    expect(await settled(played)).toBe('ended');
  });

  it('rejects when there is no link, and asks for a new one the next time', async () => {
    const a = api(() => Promise.reject(new Error('offline')));
    const pair = pairOf(a);
    expect(await settled(pair.play(new AbortController().signal))).toBe('failed');
    expect(await settled(pair.play(new AbortController().signal))).toBe('failed');
    expect(a.mediaUrl).toHaveBeenCalledTimes(2);
  });

  it('rejects when the recording won’t load or won’t start', async () => {
    const played = pairOf().play(new AbortController().signal);
    await settled(played);
    heard[0]?.dispatchEvent(new Event('error'));
    expect(await settled(played)).toBe('failed');
    Fake.refuses = 'NotSupportedError';
    expect(await settled(pairOf().play(new AbortController().signal))).toBe('failed');
  });

  it('falls silent on stop, and never starts if stopped before its link came', async () => {
    const control = new AbortController();
    const played = pairOf().play(control.signal);
    await settled(played);
    control.abort();
    expect(heard[0]?.paused).toBe(true);
    expect(await settled(played)).toBe('ended');

    const early = new AbortController();
    const second = pairOf().play(early.signal);
    early.abort();
    expect(await settled(second)).toBe('ended');
    expect(heard).toHaveLength(1);
  });

  it('refused for a press too old is not broken: the link is kept and the next press plays', async () => {
    Fake.refuses = 'NotAllowedError';
    const a = api();
    const pair = pairOf(a);
    const table = createTable(
      () => [pair],
      () => Promise.resolve({ paid: 0 }),
      () => 0.99,
    );
    const at = table.get().game.cards.findIndex((c) => c.sound);
    table.press(at);
    await vi.advanceTimersByTimeAsync(0);
    expect([...table.get().mute]).toEqual([]);
    Fake.refuses = '';
    table.press(at);
    await vi.advanceTimersByTimeAsync(0);
    expect(heard.at(-1)).toMatchObject({ src: 'signed:1', paused: false });
    expect(a.mediaUrl).toHaveBeenCalledTimes(1);
  });

  it('that stalls is given up on by the table, and silenced', async () => {
    const pair = pairOf();
    const table = createTable(
      () => [pair],
      () => Promise.resolve({ paid: 0 }),
      () => 0.99,
    );
    const at = table.get().game.cards.findIndex((c) => c.sound);
    table.press(at);
    await vi.advanceTimersByTimeAsync(STALL_MS);
    expect(heard[0]?.paused).toBe(true);
    expect([...table.get().mute]).toEqual([word.id]);
  });
});

describe('an Arabic card’s words (#1914)', () => {
  it('names the sign and writing, and shortens a word’s meaning for the card and aloud', () => {
    expect(pairOf()).toMatchObject({
      // Fitted to the card, both.
      sign: { type: FitWord, props: { children: 'بَاب' } },
      signName: 'بَاب',
      writtenName: 'bāb, בַּאבּ',
      lang: 'ar',
      dir: 'rtl',
      meaning: { type: FitWord, props: { children: 'door; gate; entrance' } },
      meaningName: 'door; gate; entrance',
    });
  });

  it('hyphenates a long word on the card only', () => {
    const [pair] = arabicPairs(
      { kind: 'words', pairs: [{ ...word, meaning: 'Congratulations' }] },
      api(),
    );
    expect(pair?.meaning).toMatchObject({ props: { children: 'Congratu\u00adlations' } });
    expect(pair?.meaningName).toBe('Congratulations');
  });

  it('leaves a letter’s line whole', () => {
    const line = 'bāʾ, as\u00a0in بَاب (door)';
    const [pair] = arabicPairs({ kind: 'letters', pairs: [{ ...word, meaning: line }] }, api());
    expect(pair?.meaningName).toBe('bāʾ, as in بَاب (door)');
    // Its Arabic is marked on the card, and the letter alone isn’t fitted.
    expect(pair?.meaning).toMatchObject({ type: ArabicText, props: { text: line } });
    expect(pair?.sign).toBe(word.arabic);
  });

  it('marks the Hebrew and the Arabic in a spoken name', () => {
    const html = renderToStaticMarkup(pairOf().say?.('بَاب, bāb, בַּאבּ'));
    expect(html).toMatch(/<bdi lang="ar" dir="rtl"[^>]*>بَاب<\/bdi>/);
    expect(html).toContain('<bdi lang="he" dir="rtl">בַּאבּ</bdi>');
  });

  it('shows a sample of each game on the start card', () => {
    expect(samplePair('words')).toMatchObject({ signName: 'بَلَد', writtenName: 'balad, בַּלַד' });
    expect(samplePair('letters')).toMatchObject({ sign: 'ب', writtenName: 'bāb, בַּאבּ' });
  });

  it('says how many more a game needs', () => {
    expect(fewLine({ missing: 2, of: 'letters' })).toBe(
      'Pairs needs 4 letters. Learn 2 more first.',
    );
    expect(fewLine({ missing: 1, of: 'words' })).toBe('Pairs needs 4 words. Learn 1 more first.');
  });

  it('signs the game’s recordings at the deal', () => {
    const a = api();
    pairOf(a);
    expect(a.mediaUrls).toHaveBeenCalledWith(['deck/1.mp3']);
  });

  it.each([
    ['door', 'door'],
    ['write; destine', 'write; destine'],
    ['vote; voice; vote; sound', 'vote; voice; sound'],
    ['the state of being young; youth', 'the state of being young'],
    ['a sort of bread (flat, round); loaf', 'a sort of bread'],
    ['community; society', 'community; society'],
    ['company; corporation', 'company; corporation'],
    ['company; corporations', 'company'],
    ['(said to someone fresh from a shower)', '(said to someone fresh from a shower)'],
  ])('shortens “%s” to “%s”', (long, short) => {
    expect(shortMeaning(long)).toBe(short);
  });

  it('keeps to the rule over every word of the path', () => {
    for (const { gloss } of WORD_CHAPTERS.flatMap((c) => c.words)) {
      const short = shortMeaning(gloss);
      const senses = short.split('; ');
      const all = gloss.split(/;\s*/);
      expect(short, gloss).not.toBe('');
      // Whole senses, each once, in the dictionary's order, the first among them.
      expect(new Set(senses).size, gloss).toBe(senses.length);
      expect(all[0]?.startsWith(senses[0] ?? '') || all[0]?.includes('('), gloss).toBe(true);
      for (const s of senses.slice(1)) expect(all, gloss).toContain(s);
      // Only a first sense that is longer by itself goes over.
      if (senses.length > 1) expect(short.length, gloss).toBeLessThanOrEqual(20);
    }
  });
});
