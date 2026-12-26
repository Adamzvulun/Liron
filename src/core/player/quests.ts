// Today's quests on the Notice Board (#26). Each subject names its own line (ADR 0019); the
// platform adds the daily contract. Subject lines carry no reward until quests are real (E10,
// #46), so the board never promises what nothing pays (2026-11-04 review). Once a subject's road
// is loaded, its line is the compass instead (docs/game/the-road.md). Below them come today's
// contracts (#46): each on the Notice Board, one summary line in the square's list.
import { PLACE_PATHS } from '../city/layout.ts';
import type { TodaysContracts } from '../progress/store.ts';
import type { SubjectInfo, SubjectQuest } from '../subject.ts';
import type { CompassLine } from './compass.ts';

export interface Quest extends SubjectQuest {
  /** Unique in the list (defaults to the giver). */
  key?: string;
  /** Finished and paid: the board stamps it. */
  done?: boolean;
  /** Who gives the quest, shown in capitals above it. */
  giver: string;
  /** How far along it is, e.g. "Step 14 of 74". */
  progress?: string;
  /** A quiet line under it: a step the road is waiting on. */
  note?: string;
  /** A guild not started yet, said in a quieter voice. */
  quiet?: boolean;
  /** What it pays, if anything. */
  reward?: string;
  /** Where to go for it. */
  href: string;
  /** CSS colour of its guild. */
  color: string;
}

/**
 * The guilds' lines, then the daily goal. A guild whose road is loaded shows its compass (the
 * one thing to do now, docs/game/the-road.md §6) in the compass's order. A guild without a road
 * shows its plain line; one whose road couldn't be read has no row: its opening step
 * would pass for the player's (#1012).
 */
export function todaysQuests(
  subjects: readonly SubjectInfo[],
  goalMinutes: number,
  /** Undefined until the roads are read. */
  compass?: readonly CompassLine[],
): Quest[] {
  const onRoad = (compass ?? []).map((c) => ({
    key: c.subject,
    giver: c.giver,
    text: c.text,
    ...(c.progress && { progress: c.progress }),
    ...(c.waiting && { note: c.waiting }),
    ...(c.quiet && { quiet: true }),
    href: c.href,
    color: c.color,
  }));
  const plain = subjects.flatMap((s) =>
    s.quest && s.building && !(compass && (s.road || compass.some((c) => c.subject === s.id)))
      ? [
          {
            ...s.quest,
            // The compass line's key too: a new one would redraw the row and drop its focus.
            key: s.id,
            giver: s.place,
            href: PLACE_PATHS[s.building],
            color: s.guildColor,
          },
        ]
      : [],
  );
  return [
    ...onRoad,
    ...plain,
    {
      giver: 'Daily goal',
      text: `Practice ${goalMinutes} minutes today`,
      reward: 'The daily chest',
      href: '/notice-board',
      color: '#e8a93a',
    },
  ];
}

const BOARD_COLOR = '#e8a93a';

/** Said when a streak shield covered the days just missed (ADR 0034), or null. */
export function shieldNote(today: { streak: number; shieldedDays: number }): string | null {
  if (!today.shieldedDays) return null;
  const days = `${today.streak}-day streak`;
  return today.shieldedDays === 1
    ? `A streak shield saved your ${days}`
    : `${today.shieldedDays} streak shields saved your ${days}`;
}

/**
 * Today's contracts (ADR 0032): one line each on the Notice Board (`full`), or one line in the
 * square's list saying how many are done and what's left to earn.
 */
export function contractQuests(
  subjects: readonly SubjectInfo[],
  today: TodaysContracts | null,
  full: boolean,
  /** The subjects whose story is on. A paid contract keeps its line and name without (#1487). */
  on: readonly SubjectInfo[] = subjects,
): Quest[] {
  const contracts = (today?.contracts ?? []).filter(
    (c) => c.paid || !c.subject || on.some((s) => s.id === c.subject),
  );
  if (!contracts.length) return [];
  if (!full) {
    const done = contracts.filter((c) => c.paid).length;
    const left = contracts.filter((c) => !c.paid).reduce((sum, c) => sum + c.gold, 0);
    return [
      {
        giver: 'Contracts',
        text: `${done} of ${contracts.length} done today`,
        reward: left ? `${left} gold left to earn` : 'All paid',
        href: '/notice-board',
        color: BOARD_COLOR,
        done: left === 0,
      },
    ];
  }
  return contracts.map((c) => {
    const subject = subjects.find((s) => s.id === c.subject);
    return {
      key: c.id,
      giver: subject ? `${subject.place} contract` : 'Habit contract',
      text: c.text,
      progress: c.paid ? 'Done' : `${c.progress}/${c.target}`,
      reward: `${c.gold} gold`,
      href: subject?.building ? PLACE_PATHS[subject.building] : '/notice-board',
      color: subject?.guildColor ?? BOARD_COLOR,
      done: c.paid,
    };
  });
}

/**
 * The rows of the Quests list. The Notice Board (`full`) has every contract and the daily goal; on
 * the square the hourglass is the goal's one home (#965).
 */
export function questRows(
  subjects: readonly SubjectInfo[],
  goalMinutes: number,
  compass: readonly CompassLine[] | undefined,
  contracts: TodaysContracts | null,
  full: boolean,
  on: readonly SubjectInfo[] = subjects,
): Quest[] {
  const lines = todaysQuests(on, goalMinutes, compass);
  return [
    ...(full ? lines : lines.filter((q) => q.giver !== 'Daily goal')),
    ...contractQuests(subjects, contracts, full, on),
  ];
}
