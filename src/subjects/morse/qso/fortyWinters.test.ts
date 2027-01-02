import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { MORSE_CHARS } from '../code.ts';
import { parseProgress } from '../lesson/progress.ts';
import {
  applyFinale,
  choicesFor,
  FINALE_MESSAGES,
  FINALE_STORY,
  FINALE_XP,
  finaleOpen,
  finalePassed,
  finaleResult,
  pickMessage,
  reportFinale,
  REPLY_DIT_MS,
} from './fortyWinters.ts';

const KEYABLE = new Set([...MORSE_CHARS.map((c) => c.char), ' ']);
/** The first of a list, which the test needs to be there. */
function must<T>(x: T | undefined): T {
  if (x === undefined) throw new Error('missing');
  return x;
}
const first = must(FINALE_MESSAGES[0]);
const right = first.questions.map((q) => q.answer);

describe('Forty Winters, the Morse capstone', () => {
  it('has at least six messages, so a retry is not a memory test', () => {
    expect(FINALE_MESSAGES.length).toBeGreaterThanOrEqual(6);
    expect(new Set(FINALE_MESSAGES.map((m) => m.text)).size).toBe(FINALE_MESSAGES.length);
    expect(FINALE_STORY.title).toBe('Forty Winters');
  });

  it('sends and asks only what Morse can carry, with a reply of about 25 characters', () => {
    for (const m of FINALE_MESSAGES) {
      for (const c of m.text + m.reply) expect(KEYABLE.has(c), `${m.id}: ${c}`).toBe(true);
      expect(m.reply.length).toBeGreaterThanOrEqual(20);
      expect(m.reply.length).toBeLessThanOrEqual(30);
      for (const q of m.questions) expect(q.wrong).not.toContain(q.answer);
    }
  });

  // #1856: nothing shown before or beside a question settles it (docs/game/wrong-answers.md).
  it('has no answer in the title or the intro, and no ask naming another question’s answer', () => {
    const words = (s: string) => s.toLowerCase().match(/[a-z]+/g) ?? [];
    const plain = new Set(['the', 'its', 'her', 'you', 'whether']);
    const shown = words(`${FINALE_STORY.title} ${FINALE_STORY.intro}`).join(' ');
    for (const m of FINALE_MESSAGES)
      for (const q of m.questions) {
        expect(shown, q.answer).not.toContain(words(q.answer).join(' '));
        const told = m.questions.filter((o) => o !== q).flatMap((o) => words(o.ask));
        const named = words(q.answer).filter(
          (w) => w.length > 2 && !plain.has(w) && told.includes(w),
        );
        expect(named, `${m.id}: ${q.answer}`).toEqual([]);
      }
  });

  it('gives a word of the answer that the title or intro says to a wrong answer too', () => {
    const words = (s: string) => s.toLowerCase().match(/[a-z]+/g) ?? [];
    const plain = new Set(['the', 'its', 'her', 'you']);
    const shown = new Set(words(`${FINALE_STORY.title} ${FINALE_STORY.intro}`));
    for (const m of FINALE_MESSAGES)
      for (const q of m.questions) {
        const told = words(q.answer).filter((w) => w.length > 2 && !plain.has(w) && shown.has(w));
        const wrong = q.wrong.flatMap(words);
        if (told.length)
          expect(
            told.filter((w) => wrong.includes(w)),
            `${m.id}: ${q.answer}`,
          ).not.toEqual([]);
      }
  });

  it('offers wrong answers of one length with the answer, none of them in the message', () => {
    for (const m of FINALE_MESSAGES)
      for (const q of m.questions) {
        const all = [q.answer, ...q.wrong];
        expect(new Set(all.map((c) => c.toLowerCase())).size, q.ask).toBe(all.length);
        const lengths = all.map((c) => c.length);
        expect(Math.max(...lengths), q.ask).toBeLessThanOrEqual(2 * Math.min(...lengths));
        for (const w of q.wrong)
          expect(` ${m.text} `, `${m.id}: ${w}`).not.toContain(` ${w.toUpperCase()} `);
      }
  });

  it('never picks the message heard last', () => {
    for (let i = 0; i < 50; i++) expect(pickMessage(first.id).id).not.toBe(first.id);
    expect(pickMessage(null, () => 0).id).toBe(first.id);
  });

  it('offers every choice once', () => {
    const q = must(first.questions[0]);
    expect(choicesFor(q, () => 0.5).sort()).toEqual([q.answer, ...q.wrong].sort());
  });

  it('passes only with all three understood, the reply read, at 15 wpm or faster', () => {
    const clean = { text: first.reply, ditMs: REPLY_DIT_MS };
    expect(finaleResult(first, right, clean)).toMatchObject({
      understood: 3,
      read: true,
      passed: true,
    });
    expect(finaleResult(first, right, clean).wpm).toBe(15);
    expect(finaleResult(first, ['x', ...right.slice(1)], clean).passed).toBe(false);
    expect(finaleResult(first, right, { text: 'SHE IS HERE', ditMs: 60 }).read).toBe(false);
    const slow = finaleResult(first, right, { text: first.reply, ditMs: 83 });
    expect(slow).toMatchObject({ read: true, fast: false, passed: false });
  });

  it('never calls a speed shown as 15 wpm or more too slow (#1623)', () => {
    // Quarter milliseconds: the decoder's dit is a fraction, not a whole number.
    for (let ditMs = 60; ditMs <= 120; ditMs += 0.25) {
      const r = finaleResult(first, right, { text: first.reply, ditMs });
      expect([ditMs, r.fast, r.passed]).toEqual([ditMs, r.wpm >= 15, r.wpm >= 15]);
    }
  });

  it('opens for a Ghost of the Ether, and is passed once', () => {
    const p = parseProgress({});
    expect(finaleOpen(p)).toBe(false);
    expect(finaleOpen({ ...p, ranks: ['ghost'] })).toBe(true);
    const pass = finaleResult(first, right, { text: first.reply, ditMs: 60 });
    const after = applyFinale(p, pass);
    expect(finalePassed(after)).toBe(true);
    expect(applyFinale(after, pass)).toBe(after);
  });
});

describe('saving an attempt at Forty Winters', () => {
  it('pays the pass and its event once, any other try a little', async () => {
    const saveSession = vi.fn<SubjectApi['saveSession']>().mockResolvedValue(undefined);
    const api = { saveSession } as unknown as SubjectApi;
    const before = parseProgress({});
    const pass = finaleResult(first, right, { text: first.reply, ditMs: 60 });
    const fail = { ...pass, passed: false };
    const after = applyFinale(before, pass);
    await reportFinale(api, before, before, fail, 90);
    await reportFinale(api, before, after, pass, 120);
    await reportFinale(api, after, after, pass, 60);
    expect(saveSession.mock.calls.map(([s]) => [s.xp, s.minutes, s.events])).toEqual([
      [FINALE_XP.try, 1.5, []],
      [FINALE_XP.pass, 2, [{ kind: 'trial-forty-winters' }]],
      [FINALE_XP.try, 1, []],
    ]);
    expect([FINALE_XP.try, FINALE_XP.pass]).toEqual([10, 120]);
  });
});
