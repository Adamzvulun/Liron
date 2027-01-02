// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  astray,
  cepstrum,
  dtw,
  endOf,
  equalError,
  mfcc,
  sounds,
  statsOf,
  trim,
  wordOf,
  wrongSound,
} from '../scripts/closeness-eval.ts';

const tone = (hz: number, seconds: number, loud = 0.5) =>
  Float32Array.from(
    { length: seconds * 16000 },
    (_, i) => loud * Math.sin((2 * Math.PI * hz * i) / 16000),
  );

describe('the signal math', () => {
  it('gives no cepstrum to a flat spectrum, and one coefficient to one cosine', () => {
    expect(Math.max(...cepstrum(Array(26).fill(3)).map(Math.abs))).toBeLessThan(1e-9);
    const c = cepstrum(
      Array.from({ length: 26 }, (_, j) => Math.cos((Math.PI * 2 * (j + 0.5)) / 26)),
    );
    expect(c[1]).toBeCloseTo(Math.sqrt(13));
    expect(c.filter((v) => Math.abs(v) > 1e-9)).toHaveLength(1);
  });

  it('takes no notice of loudness', () => {
    const two = (loud: number) =>
      Float32Array.from([...tone(300, 0.2, loud), ...tone(1500, 0.2, loud)]);
    expect(dtw(mfcc(two(0.5)), mfcc(two(0.05))).mean).toBeLessThan(0.05);
  });

  it('warps time, and measures the distance per step', () => {
    expect(dtw([[0], [1], [2]], [[0], [1], [1], [2]])).toEqual({ mean: 0, worst: 0 });
    expect(dtw([[0], [0]], [[3], [3]])).toEqual({ mean: 3, worst: 3 });
    expect(dtw([], [[1]]).mean).toBe(Infinity);
  });

  it('shows a short wrong piece in the worst stretch, which the mean hides', () => {
    const right = Array.from({ length: 200 }, () => [0]);
    const wrong = right.map((v, i) => (i >= 100 && i < 110 ? [6] : v));
    const d = dtw(right, wrong);
    expect(d.mean).toBeLessThan(0.5);
    expect(d.worst).toBeGreaterThan(3);
  });

  it('cuts the silence', () => {
    const x = new Float32Array(48000);
    x.set(tone(200, 1), 16000);
    // One second of tone and a few frames of margin on each side.
    expect(Math.abs(trim(x).length / 16000 - 1.05)).toBeLessThan(0.06);
  });

  it('keeps a quiet first sound of a word cut out of a sentence', () => {
    // Silence, then a sentence; the word is a hiss 20 dB under its vowel, then the vowel.
    const sentence = new Float32Array(32000);
    sentence.set(tone(3000, 0.25, 0.03), 8000);
    sentence.set(tone(200, 1), 12000);
    const word = sentence.subarray(8000, 28000);
    expect(trim(word, sentence).length).toBe(word.length);
    // Judged by itself, with no silence to set the floor by, the hiss was cut off.
    expect(trim(word).length).toBeLessThan(word.length - 3000);
  });

  it('measures a take against its own mean, or that of other takes', () => {
    const x = Float32Array.from([...tone(300, 0.2), ...tone(1500, 0.2)]);
    const raw = mfcc(x, 1, 'none');
    const of = statsOf(raw);
    // The take's own numbers give the same as 'take'; its mean alone keeps the spread.
    expect(mfcc(x, 1, of)).toEqual(mfcc(x));
    const mean = statsOf(mfcc(x, 1, 'mean'));
    expect(mean.mean[0]).toBeCloseTo(0, 4);
    expect(mean.sd[0]).toBeCloseTo(of.sd[0], 4);
  });

  it('finds where a stretch ends inside a longer take, said slower or not', () => {
    const hay = [[9], [9], [1], [2], [2], [3], [7], [7]];
    expect(endOf([[1], [2], [3]], hay)).toBe(5);
    // Told where to look, it ends there.
    expect(endOf([[1], [2], [3]], hay, 0, 3)).toBe(3);
  });
});

describe('the checks on the measurement', () => {
  const takes = (lengths: Record<string, number[]>) =>
    new Map(
      Object.entries(lengths).map(([speaker, ns]) => [
        speaker,
        new Map(ns.map((length, i) => [`w${i}`, { length }])),
      ]),
    );

  it('leaves out a cut no take of that word is as long as, slow talkers kept', () => {
    const usual = [10, 20, 30, 10, 20];
    const slow = usual.map((n) => n * 1.6);
    expect(
      astray(takes({ a: usual, b: usual, c: usual, d: slow, e: [10, 20, 60, 4, 20] })),
    ).toEqual(['e w2', 'e w3']);
    // Too few others to say what is usual.
    expect(astray(takes({ a: [10], b: [10], c: [90] }))).toEqual([]);
  });

  it('gives the equal error rate', () => {
    expect(equalError([1, 2, 3], [4, 5, 6])).toBe(0);
    expect(equalError([1, 2, 3, 4], [1, 2, 3, 4])).toBeCloseTo(0.5);
    expect(equalError([1, 2, 3, 6], [4, 7, 8, 9])).toBeCloseTo(0.25);
  });
});

describe('the words', () => {
  const kind = (a: string, b: string) => wrongSound(sounds(a), sounds(b));

  it('reads a file name as sounds', () => {
    expect(sounds('d3aabat')).toEqual(['d3', 'aa', 'b', 'a', 't']);
    expect(sounds('bat3t3aar')).toEqual(['b', 'a', 't3:', 'aa', 'r']);
    expect(sounds('7iith')).toEqual(['7', 'ii', 'th']);
    expect(['kataak1.wav', 'tabiit31.wav', 'kadak_a.wav', 'biitX.wav'].map(wordOf)).toEqual([
      'kataak',
      'tabiit3',
      'kadak',
      null,
    ]);
  });

  it('names the one sound two words differ by, and its place', () => {
    expect(kind('tab', 't3ab')).toEqual({ kind: 'ت/ط', place: 'initial' });
    expect(kind('bas', 'bas3')).toEqual({ kind: 'س/ص', place: 'final' });
    expect(kind('battaar', 'bat3t3aar')).toEqual({ kind: 'ت/ط', place: 'medial' });
    expect(kind('sab', 'saab')).toEqual({ kind: 'vowel length', place: 'medial' });
    expect(kind('sab', 'sib')?.kind).toBe('i/a/u');
    expect(kind('sa7', 'sax')?.kind).toBe('ح/خ/ق');
    expect(kind('sawib', 'sayib')?.kind).toBe('other consonant');
  });

  it('refuses the same word, two changes, and a vowel for a consonant', () => {
    expect(kind('tab', 'tab')).toBeNull();
    expect(kind('tab', 't3ib')).toBeNull();
    expect(kind('tab', 'taa')).toBeNull();
  });
});
