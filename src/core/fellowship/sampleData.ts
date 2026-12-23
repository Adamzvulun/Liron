// The samples "Unlock everything" shows the keeper (#1216; samples.ts). Made up, held in memory
// for this page only, dated from today, every name marked "Sample". Nothing here is saved.

import { DEFAULT_LOOK, type Look } from '../avatar/looks.ts';
import { STARTER, type Layout } from '../home/layout.ts';
import { localDay } from '../road/road.ts';
import type { Challenge, RoundKind } from './challenges.ts';
import type { FriendCard, FriendRequest, LetterNote, Milestone } from './fellowship.ts';
import { SAMPLE_PREFIX } from './samples.ts';
import type { FellowshipQuest, Gift, LeagueRow } from './together.ts';

export interface World {
  cards: FriendCard[];
  requests: FriendRequest[];
  /** A card for a request you accept. */
  card(from: FriendRequest): FriendCard;
  challenges: Challenge[];
  feed: Milestone[];
  notes: LetterNote[];
  /** Gifts for you: shown, never in your wardrobe. */
  gifts: Gift[];
  /** The room a visit to any sample shows. */
  room: Layout;
  /** The note you left each sample. */
  left: Record<string, string>;
  quest: FellowshipQuest;
  league: LeagueRow[];
}

const id = (n: number) => `${SAMPLE_PREFIX}${String(n).padStart(12, '0')}`;

const card = (from: FriendRequest, more: Partial<FriendCard> = {}): FriendCard => ({
  ...from,
  me: false,
  title: '',
  level: 1,
  streak: 0,
  ranks: [],
  achievements: [],
  cozy: 0,
  ...more,
});

const look = (more: Partial<Look>): Look => ({ ...DEFAULT_LOOK, ...more });

const BASMA = {
  id: id(1),
  name: 'Sample Basma',
  look: look({ skin: 'olive', hair: 'long', gear: { torso: 'robe', back: 'oud' } }),
};
const OMAR = {
  id: id(2),
  name: 'Sample Omar',
  look: look({
    build: 'broad',
    skin: 'umber',
    beard: 'full',
    gear: { head: 'tarboosh', torso: 'tunic' },
  }),
};
const LINA = {
  id: id(3),
  name: 'Sample Lina',
  look: look({ skin: 'bronze', hair: 'curly', gear: { torso: 'tunic', back: 'satchel' } }),
};

export function makeWorld(me: string, now: Date): World {
  const ago = (days: number) =>
    localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
  const monday = ago((now.getDay() + 6) % 7);

  const challenge = (
    n: number,
    kind: RoundKind,
    mine: boolean,
    friend: { id: string; name: string },
    state: Challenge['state'],
    days: number,
    sent: [score: number, best: number | null],
    answer: [score: number | null, best: number | null] = [null, null],
  ): Challenge => {
    const you = { id: me, name: 'You' };
    const [from, to] = mine ? [you, friend] : [friend, you];
    return {
      id: id(100 + n),
      kind,
      mine,
      state,
      sent: ago(days),
      from: { id: from.id, name: from.name, score: sent[0], best: sent[1] },
      to: { id: to.id, name: to.name, score: answer[0], best: answer[1] },
    };
  };

  return {
    cards: [
      card(BASMA, {
        title: 'Friend of the House',
        level: 14,
        streak: 23,
        ranks: ['morse:rank-operator', 'arabic:rank-friend'],
        achievements: ['first-light', 'week-of-embers'],
        cozy: 14,
      }),
      card(OMAR, {
        level: 7,
        streak: 5,
        ranks: ['morse:rank-listener', 'arabic:rank-guest'],
        achievements: ['first-light'],
        cozy: 6,
      }),
      card(LINA, { level: 2, streak: 1 }),
    ],
    requests: [
      { id: id(4), name: 'Sample Tariq', look: look({ hair: 'shaved', beard: 'stubble' }) },
    ],
    card: (from) => card(from),
    challenges: [
      challenge(1, 'rush', false, BASMA, 'open', 0, [18, 22]),
      challenge(2, 'words', false, OMAR, 'open', 1, [9, 11]),
      challenge(3, 'words', true, LINA, 'open', 1, [12, 12]),
      challenge(4, 'rush', false, OMAR, 'answered', 2, [15, 19], [17, 17]),
      challenge(5, 'words', true, BASMA, 'answered', 3, [8, null], [10, null]),
      challenge(6, 'rush', true, OMAR, 'declined', 4, [14, 16]),
      challenge(7, 'words', false, LINA, 'expired', 9, [6, 7]),
    ],
    // Negative ids, as a visit's are, far from any real one.
    feed: [
      { id: -9_000_001, who: BASMA.id, kind: 'rank', detail: 'morse:rank-operator', day: ago(0) },
      { id: -9_000_002, who: OMAR.id, kind: 'trial', detail: 'morse:trial-1', day: ago(1) },
      { id: -9_000_003, who: BASMA.id, kind: 'streak', detail: '21', day: ago(2) },
    ].map((m) => ({
      ...(m as Omit<Milestone, 'name' | 'me'>),
      name: m.who === BASMA.id ? BASMA.name : OMAR.name,
      me: false,
    })),
    notes: [
      { id: 9_000_000_001, from: BASMA.id, name: BASMA.name, note: 'tea', day: ago(0) },
      { id: 9_000_000_002, from: OMAR.id, name: OMAR.name, note: 'bye', day: ago(1) },
    ],
    gifts: [{ id: 9_000_000_101, from: LINA.id, name: LINA.name, item: 'tarboosh', day: ago(1) }],
    room: {
      ...STARTER,
      wallpaper: 'plaster',
      pieces: [
        ...STARTER.pieces,
        { id: 'home-plant', at: [3, 0], facing: 'right' },
        { id: 'home-cushion', at: [3, 3], facing: 'right' },
      ],
    },
    left: {},
    quest: {
      id: 'sample',
      metric: 'minutes',
      target: 300,
      gold: 0,
      week: monday,
      total: 180,
      mine: 0,
      collected: false,
    },
    league: [
      { id: BASMA.id, name: BASMA.name, xp: 320, me: false },
      { id: OMAR.id, name: OMAR.name, xp: 140, me: false },
      { id: LINA.id, name: LINA.name, xp: 30, me: false },
    ],
  };
}
