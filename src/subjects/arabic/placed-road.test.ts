// The road, the journey and the way a placed player is carried along them (#1550).
import { describe, expect, it } from 'vitest';
import { heldRanks } from '../../core/ranks/ranks.ts';
import { standingLine, type RoadStep } from '../../core/road/road.ts';
import { WORD_CHAPTERS } from './core/wordChapters.ts';
import { arabicJourney } from './journey.tsx';
import { LESSON_COUNT } from './letters.ts';
import { PHRASE_SETS } from './phrases/sets.ts';
import {
  applyTrial,
  applyWordTrial,
  parseProgress,
  NEW_PROGRESS,
  place,
  skippedTrials,
  type ArabicProgress,
} from './progress.ts';
import { ARABIC_RANKS, arabicStanding, SLATE_IDS } from './ranks.ts';
import {
  ARABIC_CHECKS,
  ARABIC_ROAD,
  arabicDone,
  arabicRoad,
  arabicRules,
  arabicSeed,
} from './road.ts';

const CTX = { today: '2026-12-26', partner: 'ready', licensee: true, due: 0 } as const;
const journey = arabicJourney({ partner: 'ready', licensee: true });
const step = (id: string) => ARABIC_ROAD.find((s) => s.id === id) as RoadStep;
const nextId = (known: number) => {
  const now = arabicRoad(place(NEW_PROGRESS, known), CTX).now;
  return now.kind === 'step' ? now.step.id : undefined;
};

describe('a placed player’s road', () => {
  it('goes on from their part', () => {
    expect(nextId(0)).toBe(arabicRoad(NEW_PROGRESS, CTX).position?.step.id);
    expect(nextId(3)).toBe('lesson:4');
    expect(nextId(LESSON_COUNT)).toBe('pass:2');
    expect(nextId(LESSON_COUNT + 3)).toBe('pass:5');
  });

  it('claims nothing that wasn’t done, and gives no button that counts it again', () => {
    const data = journey(place(NEW_PROGRESS, LESSON_COUNT + 1));
    for (const id of ['lesson:1', 'trial:1', 'pass:2', 'trial:2']) {
      expect(data.skipped?.(step(id))).toBe(true);
      expect(arabicDone(step(id), place(NEW_PROGRESS, LESSON_COUNT + 1))).toBe(true);
    }
    expect(data.skipped?.(step('pass:3'))).toBe(false);
    expect(data.again(step('trial:1'))).toBeNull();
    expect(data.again(step('trial:2'))).toBeNull();
    expect(data.face?.(step('trial:1'))).toBe('skipped');
    expect(data.face?.(step('trial:2'))).toBeUndefined();
  });

  it('a rank behind a skipped trial waits, names it, and says where it is', () => {
    const at = arabicSeed(ARABIC_ROAD.findIndex((s) => s.id === 'rank-traveler')) as object;
    const p = parseProgress({ ...at, placed: LESSON_COUNT + 1, guest: false, ranks: [] });
    expect(arabicRoad(p, CTX).waiting?.line).toBe(
      'Guest waits: Pass the Painted Sign. It’s in Your journey.',
    );
  });

  it('a passed skipped trial is no longer skipped, and the next has the button', () => {
    const p = { ...place(NEW_PROGRESS, LESSON_COUNT + 1), guest: true };
    const data = journey(p);
    expect(data.skipped?.(step('trial:1'))).toBe(false);
    expect(data.face?.(step('trial:2'))).toBe('skipped');
  });

  it('never placed: nothing is skipped', () => {
    const data = journey(NEW_PROGRESS);
    expect(ARABIC_ROAD.some((s) => data.skipped?.(s))).toBe(false);
  });
});

/** One word chapter played at the innkeeper’s table: its words met, and on to the next. */
const playChapter = (p: ArabicProgress): ArabicProgress => {
  const wc = p.words.chapter;
  const met = (WORD_CHAPTERS[wc - 1]?.words ?? []).map((w) => w.deck);
  return {
    ...p,
    words: {
      ...p.words,
      sessions: p.words.sessions + 1,
      chapter: Math.min(wc + 1, WORD_CHAPTERS.length),
      done: wc >= WORD_CHAPTERS.length,
      met: [...new Set([...p.words.met, ...met])],
    },
  };
};
const takeTrial = (p: ArabicProgress, road: number) =>
  road === 1 ? applyTrial(p, 1, 0.9).next : applyWordTrial(p, road, 1, 0.9).next;
const takeSkipped = (p: ArabicProgress) => {
  const road = skippedTrials(p)[0];
  expect(road, 'sent to Your journey with a trial there').toBeDefined();
  return takeTrial(p, road as number);
};

/** The compass’s step done the way a player does it. */
const play = (s: RoadStep, p: ArabicProgress): ArabicProgress => {
  const [kind, key] = s.id.split(':');
  if (kind === 'trial') return takeTrial(p, Number(key));
  if (kind === 'pass' || s.id.endsWith('thousand-words')) {
    expect(p.words.done, `${s.id} is offered with no chapter left`).toBe(false);
    return playChapter(p);
  }
  return arabicRules.complete?.(s, p) as ArabicProgress;
};

/** What the road’s line asks for, done the way a player does it. */
const obey = (line: string, p: ArabicProgress): ArabicProgress => {
  if (line.includes('Your journey')) return takeSkipped(p);
  if (line.includes('phrase set')) return { ...p, phraseSet: PHRASE_SETS.length + 1 };
  if (line.includes('slate')) {
    expect(ARABIC_CHECKS['the-whole-slate']?.open(p), 'the slate is open').toBe(true);
    return { ...p, written: [...SLATE_IDS] };
  }
  if (line.includes('words')) {
    expect(p.words.done, line).toBe(false);
    return playChapter(p);
  }
  if (line.includes('old friend'))
    return { ...p, chat: { ...p.chat, met: { 2: 9, 3: 9, 4: 9, 5: 9, 6: 9 } } };
  if (line.includes('chat') || line.includes('lines'))
    return { ...p, chat: { ...p.chat, chats: p.chat.chats + 20, best: 8 } };
  throw new Error(`no way to do: ${line}`);
};

describe('the whole road of a placed player', () => {
  const last = LESSON_COUNT + WORD_CHAPTERS.length - 1;
  it.each([3, 8, 9, 12, 60, last])(
    'placed at %i: every stop has an open step or says what to do, to the end',
    (known) => {
      let p = place(NEW_PROGRESS, known);
      for (let i = 0; i < 2000; i++) {
        // The hall offers every rank that is met as soon as you come in.
        const met = heldRanks(ARABIC_RANKS, arabicStanding(p)).map((x) => x.id);
        p = { ...p, ranks: [...new Set([...p.ranks, ...met])] };
        const r = arabicRoad(p, CTX);
        if (!r.position) break;
        const was = JSON.stringify(p);
        if (r.now.kind === 'step') p = play(r.now.step, p);
        else {
          expect(r.waiting?.line, `stops without a word at ${r.position.step.id}`).toBeDefined();
          p = obey(r.waiting?.line ?? '', p);
        }
        expect(JSON.stringify(p), `nothing moves at ${r.position.step.id}`).not.toBe(was);
      }
      expect(arabicRoad(p, CTX).position).toBeNull();
    },
  );

  it('at every place, nothing done at the start says “again” unless it was played', () => {
    for (let known = 0; known <= last; known++) {
      const p = place(NEW_PROGRESS, known);
      const data = journey(p);
      const claimed = ARABIC_ROAD.filter(
        (s) => data.done(s) && !data.skipped?.(s) && data.again(s) && data.again(s) !== 'visit',
      );
      expect(
        claimed.map((s) => s.id),
        `placed at ${known}`,
      ).toEqual([]);
    }
  });
});

describe('a placed player at the road’s end (#1550)', () => {
  const done = parseProgress(arabicSeed(ARABIC_ROAD.length));
  const at = (p: typeof done) =>
    arabicRoad(p, { today: '2026-12-26', partner: 'ready', licensee: true, due: 0 });

  it('isn’t told every step was walked; a player never placed still is', () => {
    expect(standingLine(at(done))).toBe(`All ${ARABIC_ROAD.length} steps walked`);
    expect(at(done).skipped).toBeUndefined();
    expect(standingLine(at({ ...done, placed: LESSON_COUNT }))).toBe('The end of the road');
  });
});
