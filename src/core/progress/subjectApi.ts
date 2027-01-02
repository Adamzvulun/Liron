import { signedInId } from '../auth/accounts.ts';
import { leftBehind, onceOwned, pageOwner, tellLost } from '../auth/pageAccount.ts';
import {
  SUBJECT_ID,
  type ReviewStatus,
  type SaveStatus,
  type SessionReport,
  type SubjectApi,
  type SubjectInfo,
  MAX_DUE_ONLY,
  MovedOnError,
} from '../subject.ts';
import type { StoredRating } from '../rating/ratings.ts';
import type { Item, Lesson } from '../content/schema.ts';
import { phaseOf, type StoredCard } from '../srs/grades.ts';

/** ts-fsrs loads with the first review saved, not with the square (#137). */
type Scheduler = typeof import('../srs/scheduler.ts');
let scheduler: Promise<Scheduler> | null = null;
/**
 * ts-fsrs loads on its own (#137). It starts loading when a subject's state is read, which every
 * lesson does as it opens, so it's there by the save; a failed load is tried again next time.
 */
const loadScheduler = (): Promise<Scheduler> =>
  (scheduler ??= import('../srs/scheduler.ts').catch((e: unknown) => {
    scheduler = null;
    throw e;
  }));
import { MAX_MARKS, changeKept, readKept, type Kept } from './unsavedStore.ts';
import { rateResult, toSkillRating } from '../rating/ratings.ts';
import {
  Refused,
  type Award,
  type Marks,
  type ProgressStore,
  type Saved,
  type SessionWrite,
} from './store.ts';
import type { ContentSource } from '../content/privateContent.ts';
import { PartnerError, type PartnerSource } from '../partner.ts';
import { NO_ROUNDS, type RoundsApi } from '../fellowship/challenges.ts';
import type { WireApi } from '../fellowship/wire.ts';
import { NO_WIRE } from '../fellowship/liveLinks.ts';
import { SpeechError, type SendChoice, type SpeechSource } from '../speech.ts';
import { holdReloadWhile, holdRound } from '../staleTab.ts';
import { forgetUnsaid, resultsLeft } from '../player/paidContracts.ts';
import { MEDIA_PATH, MEDIA_PATH_MAX, PACK_SOURCE } from '../content/patterns.ts';

const MAX_XP = 10_000; // per call; the same limits are enforced again in the database
const MAX_MINUTES = 240;
const MAX_DUE = 500;

const checkItemId = (itemId: string) => {
  if (typeof itemId !== 'string' || itemId.length < 1 || itemId.length > 128) {
    throw new RangeError(`Item ids are 1-128 characters, got "${String(itemId)}"`);
  }
};

const MAX_RATED_ITEMS = 500;
/** At most this many media links in one `mediaUrls` request. */
export const MAX_MEDIA_LINKS = 100;
/** Per session; the database enforces the same limits (ADR 0031). */
const MAX_SESSION_ITEMS = 200;
/** Events a session may report, and the most of one kind at once (as the database). */
const MAX_EVENTS = 50;
const MAX_EVENT_COUNT = 100;

const statusOf = (card: StoredCard): ReviewStatus => ({
  due: new Date(String(card.due)),
  phase: phaseOf(card),
  reps: Number(card.reps ?? 0),
  lapses: Number(card.lapses ?? 0),
});

/** `on` with one more of this page's own saves; the database takes at most `MAX_MARKS`. */
const grown = (on: Marks, save: string): Marks =>
  on.length < MAX_MARKS ? [...on, save] : [on[0] ?? null, ...on.slice(2 - MAX_MARKS), save];

/**
 * Builds the API the platform hands to one subject, bound to that subject's id.
 * `onAward` lets the platform update the HUD and celebrate level-ups. `content` serves the
 * subject's private content; without it, asking for content fails.
 */
export function subjectApi<State extends object>(
  subject: Pick<SubjectInfo, 'id' | 'skills'> & Partial<Pick<SubjectInfo, 'place'>>,
  store: ProgressStore,
  onAward: (award: Award) => void = () => {},
  content: ContentSource | null = null,
  speech: SpeechSource | null = null,
  partner: PartnerSource | null = null,
  rounds: RoundsApi = NO_ROUNDS,
  wire: WireApi = NO_WIRE,
  choice: SendChoice | null = null,
  onContracts: (ids: string[]) => void = () => {},
  finishPairs: ProgressStore['finishPairs'] = (key) => store.finishPairs(key),
): SubjectApi<State> {
  const packs = new Map<string, Promise<{ items: Item[]; lessons: Lesson[] }>>();
  // The private media each loaded pack names: a subject may only link files its own content names
  // (ADR 0019; security review L2).
  const named = new Map<string, Promise<Set<string>>>();
  const id = subject.id;
  if (!SUBJECT_ID.test(id)) throw new Error(`Invalid subject id: "${id}"`);
  const skills = subject.skills;
  for (const skill of skills ?? []) {
    if (!SUBJECT_ID.test(skill)) throw new Error(`Invalid skill id: "${skill}"`);
  }
  const checkScore = (score: number) => {
    if (typeof score !== 'number' || !(score >= 0 && score <= 1)) {
      throw new RangeError(`recordResult: score is 0 to 1, got ${score}`);
    }
  };
  const checkSeed = (itemSeed: number | undefined) => {
    if (itemSeed !== undefined && !(Number.isFinite(itemSeed) && Math.abs(itemSeed) < 5000)) {
      throw new RangeError(`recordResult: itemSeed must be a sane rating, got ${itemSeed}`);
    }
  };
  const checkSkill = (skill: string) => {
    if (typeof skill !== 'string' || !SUBJECT_ID.test(skill)) {
      throw new RangeError(`Invalid skill id: "${String(skill)}"`);
    }
    if (skills && !skills.includes(skill)) {
      throw new RangeError(`${id} has no skill "${skill}" (it has: ${skills.join(', ')})`);
    }
  };
  /** The content source, once `path` is checked: a safe path some loaded pack of ours names. */
  const checkedSource = (path: string): Promise<ContentSource> => {
    // `test` would read a non-string as its text.
    const safe = typeof path === 'string' && path.length <= MEDIA_PATH_MAX && MEDIA_PATH.test(path);
    if (!safe || path.split('/').includes('..')) {
      return Promise.reject(new RangeError(`Invalid media path: "${String(path)}"`));
    }
    if (!content) return Promise.reject(new Error('No content source in this app'));
    const source = content;
    return Promise.allSettled(named.values()).then((sets) => {
      if (!sets.some((r) => r.status === 'fulfilled' && r.value.has(path))) {
        throw new RangeError(`${id}'s content doesn't name "${path}"`);
      }
      return source;
    });
  };
  // Saves still on their way; a load waits for them, up to a limit (see `read`).
  let saving: Promise<unknown> = Promise.resolve();
  let onTheWay = false;
  const settle = <T>(p: Promise<T>): Promise<T> => {
    const all = Promise.allSettled([saving, p]).then(() => {
      if (saving === all) onTheWay = false;
      changed();
    });
    saving = all;
    onTheWay = true;
    changed();
    return p;
  };
  /** Sends to the database, unless this page was left behind. */
  const sending = async <T>(send: () => Promise<T>): Promise<T> => {
    // The device moved to another account: one notice says it for every hall, and no answer
    // comes, so none adds its own "check your connection" or calls the round saved (#1146).
    const lost = (e?: unknown) => {
      console.error('Waymark: not saved, this page is for another account', e ?? '');
      tellLost(id);
      return new Promise<never>(() => {});
    };
    // Known already: don't wait for the reads to be refused and retried.
    if (leftBehind()) return lost();
    try {
      return await send();
    } catch (e) {
      if (leftBehind()) return lost(e);
      throw e;
    }
  };
  /** A report that passed its checks, with its id and time fixed, so it can be sent again. */
  type Checked = Required<Omit<SessionReport<State>, 'state'>> & { state?: State; on: Marks };

  // What hasn't reached the database: each save from before it is sent until it got through, and
  // on the device too, for this page's account, so closing the page loses nothing (#1698,
  // ADR 0076). A round goes again under its own session id, before the next save, when the
  // connection is back, on demand and at the next visit; the database applies a session once
  // however often it's sent (ADR 0031). Without this, a run's one-time moments (a passed trial's
  // XP, the Signal Master's contact) were lost for good (review, 2026-11-19). The rules:
  // - Only the newest save's state is kept: it holds what the older ones did. A door opened
  //   meanwhile builds on it (review, 2026-11-15).
  // - The database writes a state only over one it was built on (`on`), so older progress never
  //   replaces newer, however late or in whatever order a save arrives. The round counts anyway.
  // - Only the database's no counts against it, never a connection: refused TRIES times beside
  //   saves that get through, the round is let go.
  // - Every one is held; a full device is the only limit, and then the page holds it.
  // - Saves that start together share one resend, and a resend that hangs is given up on.
  type Waiting = Kept & { stored: boolean; flying: boolean; slow?: boolean };
  let queue: Waiting[] = [];
  // The mark of what the screens here hold, and the ids of this page's own states since then: an
  // answer may be lost, and a send given up on may still arrive. Empty: nothing was read here.
  let on: Marks = [];
  // The database left a state out: newer progress is there. The screens open here hold the old, so
  // until one opens afresh (`catchUp`) their saves carry no state.
  let behind = false;
  // A door is what the last `catchUp` opened, and `readDoor` the last one a reading came back to.
  let door = 0;
  let readDoor = -1;
  /** They have caught up, and nothing has been played since: the player is told. */
  let news = false;
  /** Whether the last to leave was taken by another tab, sent or signed out. */
  let taken = false;
  /** How the last one to leave the queue left: 'saved', unless it was let go. */
  let outcome: SaveStatus = null;
  const watchers = new Set<(status: SaveStatus) => void>();
  // The reviews of saves still on their way. `saving` would tell too, but no round may wait for it.
  const onItsWay = new Set<Checked['reviews']>();
  const unsavedReviews = () => [...onItsWay, ...queue.map((e) => e.round?.reviews ?? [])].flat();
  // What a screen holds open and hasn't sent yet (a chat with no connection, InnChat).
  let open = 0;
  /** Saves on their way that nothing on the device would bring back. */
  let bare = 0;
  // Those of them a load no longer waits for: a change that isn't kept, by its mark, and minutes,
  // which have none.
  const givenUp = new Set<string>();
  let lateMinutes = 0;
  // Loads waiting on them, woken to count again by each one answered or given up on.
  const waking: (() => void)[] = [];
  const wake = () => waking.splice(0).forEach((done) => done());
  // A page left behind can save nothing, so a reload costs it nothing.
  // Every change to what is unsaved calls `changed`, which tells the other tabs.
  const tellOtherTabs = holdReloadWhile(
    () => !leftBehind() && (onTheWay || queue.length > 0 || open > 0),
    subject.place ?? id, // only tests build one without a place
    () => !leftBehind() && (bare > 0 || open > 0 || queue.some((e) => !e.stored)),
  );
  const status = (): SaveStatus => {
    const waiting = queue.filter((e) => !e.flying);
    if (waiting.length) return waiting.every((e) => e.stored) ? 'kept' : 'open';
    // A page left behind never gets its answer, and says so by itself (#1146).
    const slow = leftBehind() ? [] : queue.filter((e) => e.slow);
    if (slow.length) return slow.every((e) => e.stored) ? 'sending' : 'sending-open';
    if (news) return 'newest';
    // What signing out removed wasn't saved.
    return taken && signedInId() !== pageOwner() ? null : outcome;
  };
  // The connection may be up while the database isn't, and then no event comes: while something
  // waits, it is tried again by itself.
  const AGAIN_MS = 60_000;
  let again: ReturnType<typeof setTimeout> | undefined;
  function changed() {
    const waits = !leftBehind() && queue.some((e) => !e.flying);
    if (!waits) {
      clearTimeout(again);
      again = undefined;
    } else {
      again ??= setTimeout(() => {
        again = undefined;
        if (!leftBehind()) void saveNow();
      }, AGAIN_MS);
    }
    tellOtherTabs();
    watchers.forEach((tell) => tell(status()));
  }
  const TRIES = 3;
  const RESEND_WAIT_MS = 15_000;
  // A first send with no answer this long is said to be waiting (#1887). It isn't given up on: its
  // late answer still pays, scores and shows its notices.
  const SLOW_MS = 15_000;
  // Counted apart from the queue: a newer change may drop an entry whose send is still out.
  let slowSends = 0;
  /** Starts that clock for a send of `entry`; the answer, or the failure, stops it. */
  const timed = (entry: Waiting | null) => {
    const timer = entry
      ? setTimeout(() => {
          entry.slow = true;
          slowSends++;
          changed();
          wake();
        }, SLOW_MS)
      : undefined;
    return () => {
      clearTimeout(timer);
      if (entry?.slow) slowSends--;
      delete entry?.slow;
    };
  };

  const persist = (e: Waiting) => {
    // Only over itself: one that sign-out or another tab removed isn't written back.
    if (e.stored) changeKept(pageOwner(), (list) => list.map((x) => (x.id === e.id ? e : x)));
  };
  const remove = (e: Waiting) => {
    queue = queue.filter((x) => x !== e);
    if (e.stored) changeKept(pageOwner(), (list) => list.filter((x) => x.id !== e.id));
  };
  /** Writes what is left of an entry, or removes one that holds nothing. */
  const trim = (e: Waiting) => (e.round || e.state ? persist(e) : remove(e));
  const dropState = (e: Waiting) => {
    delete e.state;
    delete e.on;
    trim(e);
  };
  /**
   * What the database said of the state sent as `save`; true if it was left out and that is news:
   * not once a newer one of this page's has taken over from it.
   */
  const answered = (save: string, of: Waiting | null, said: Saved | null) => {
    // It is the mark stored now, so what came before it is no longer needed.
    if (said?.stateKept) on = on.slice(Math.max(0, on.indexOf(save)));
    if (said?.stateKept !== false || (of && of.state === undefined)) return false;
    // Stored now: what these screens hold, or a later save of this page's own. No other device.
    if (said.saveId !== null && on.includes(said.saveId)) return false;
    queue.filter((e) => e.state !== undefined).forEach(dropState);
    // With nothing read here, no screen holds the old: the next one opens on the newest.
    if (on.length) behind = true;
    return true;
  };
  /** Takes in what another tab did: sent, trimmed, or removed by signing out. */
  const sync = () => {
    const owner = pageOwner();
    const list = queue.some((e) => e.stored) ? readKept(owner) : null;
    if (!list) return;
    for (const e of [...queue]) {
      if (!e.stored || e.flying) continue;
      const kept = list.find((x) => x.id === e.id);
      if (!kept) {
        queue = queue.filter((x) => x !== e);
        outcome = 'saved';
        taken = true; // sent there, unless signing out removed it (`status` tells them apart)
        continue;
      }
      delete e.round;
      delete e.state;
      delete e.on;
      Object.assign(e, kept);
    }
  };
  /** Notes a save that is about to be sent, here and on the device. */
  const note = (entryId: string, state: State | undefined, round?: Kept['round']) => {
    if (!round && state === undefined) return null;
    const entry: Waiting = {
      id: entryId,
      subject: id,
      refused: 0,
      ...(round && { round }),
      ...(state !== undefined && {
        state: structuredClone(state) as Record<string, unknown>,
        on,
      }),
      stored: false,
      flying: true,
    };
    if (state !== undefined) on = grown(on, entryId);
    const olds = state === undefined ? [] : queue.filter((e) => e.state !== undefined);
    for (const e of olds) {
      delete e.state;
      delete e.on;
    }
    queue = [...queue.filter((e) => e.id !== entryId && (e.round || e.state)), entry];
    const owner = pageOwner();
    // One write adds the new one and strips the older: a full device keeps what it had. Not once
    // this account is signed out here, also from another tab.
    entry.stored =
      owner !== '' &&
      signedInId() === owner &&
      changeKept(owner, (list) => [
        ...list
          .filter((x) => x.id !== entryId)
          .map((x) => {
            if (!olds.some((o) => o.id === x.id)) return x;
            const rest = { ...x };
            delete rest.state;
            delete rest.on;
            return rest;
          })
          .filter((x) => x.round || x.state),
        entry,
      ]);
    changed();
    return entry;
  };

  // What a resend ended on: the one that didn't go, if one didn't. One object per resend, so
  // saves that shared it count its refusal once (third review, 2026-11-19).
  type Stuck = { sessionId: string; refused: boolean } | null;
  let resending: Promise<Stuck> | null = null;
  let counted: Stuck = null;
  const inTime = <T>(p: Promise<T>): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([
      p,
      new Promise<never>((_, no) => {
        timer = setTimeout(() => no(new Error('resend timed out')), RESEND_WAIT_MS);
      }),
    ]).finally(() => clearTimeout(timer));
  };
  /** Sends what waits, oldest first; answers the one that didn't go through, if one didn't. */
  const sendHeld = () =>
    (resending ??= (async (): Promise<Stuck> => {
      sync();
      for (const entry of queue.filter((e) => !e.flying)) {
        if (!queue.includes(entry)) continue;
        const { id: sessionId, round, on: marks = [] } = entry;
        const state = entry.state as State | undefined;
        let said: Saved | null = null;
        let award: Award | null = null;
        try {
          // Its state is read again just before the write: a newer save may have taken over.
          if (round) {
            const got = await inTime(
              deliver({ ...round, state, on: marks, sessionId }, () => entry.state),
            );
            ({ award } = got);
            said = got;
          } else if (state !== undefined)
            said = await inTime(store.saveState(id, state, { on: marks, id: sessionId }));
        } catch (e) {
          console.error('Waymark: not sent yet', e);
          return { sessionId, refused: e instanceof Refused };
        }
        outcome = 'saved';
        taken = false;
        answered(sessionId, entry, said);
        remove(entry);
        changed();
        pay(award);
      }
      changed();
      return null;
    })().finally(() => (resending = null)));
  const saveNow = () => settle(sendHeld()).then(() => {});
  const paid = (award: Award | null, alone?: string[]) => {
    if (award) onAward(award);
    // A contract paid by a round that earned nothing has no award to come with.
    else if (alone?.length) onContracts(alone);
  };
  /** Pays an applied save's award; a failure showing it doesn't make the save count as failed. */
  const pay = (award: Award | null, alone?: string[]) => {
    try {
      paid(award, alone);
    } catch (e) {
      console.error('Waymark: showing an award failed', e);
    }
  };
  // At the next visit, once the page has its account, what was kept for it goes out. A load
  // waits for that, as for any save (see `read`).
  onceOwned(() => {
    const kept = (readKept(pageOwner()) ?? []).filter((e) => e.subject === id);
    if (!kept.length) return;
    queue = [...kept.map((e) => ({ ...e, stored: true, flying: false })), ...queue];
    // Two tabs may each have kept a state: as anywhere, the newer one wins.
    const newest = queue.findLast((e) => e.state !== undefined);
    queue.filter((e) => e !== newest && e.state !== undefined).forEach(dropState);
    // A moment later: the sign-in client is still telling of the account, and reads wait on it.
    void settle(new Promise<void>((done) => setTimeout(done)).then(sendHeld));
  });
  globalThis.window?.addEventListener?.('online', () => {
    if (queue.length) void saveNow();
  });
  globalThis.window?.addEventListener?.('storage', () => {
    sync();
    changed();
  });
  const saveSessionNow = async ({
    state,
    reviews = [],
    results = [],
    events = [],
    xp = 0,
    minutes = 0,
    at = new Date(),
    sessionId = crypto.randomUUID(),
  }: SessionReport<State>): Promise<void> => {
    // Checked up front, so a bad report sends nothing at all.
    if (
      state !== undefined &&
      (state === null || typeof state !== 'object' || Array.isArray(state))
    ) {
      throw new TypeError('saveSession: state must be a plain object');
    }
    if (reviews.length > MAX_SESSION_ITEMS || results.length > MAX_SESSION_ITEMS) {
      throw new RangeError(`saveSession: at most ${MAX_SESSION_ITEMS} reviews and results`);
    }
    reviews.forEach((r) => checkItemId(r.itemId));
    for (const r of results) {
      checkSkill(r.skill);
      checkItemId(r.itemId);
      checkScore(r.score);
      checkSeed(r.itemSeed);
    }
    if (events.length > MAX_EVENTS) {
      throw new RangeError(`saveSession: at most ${MAX_EVENTS} events`);
    }
    for (const { kind, count = 1 } of events) {
      if (!SUBJECT_ID.test(kind)) throw new TypeError(`saveSession: bad event kind "${kind}"`);
      if (!Number.isInteger(count) || count < 1 || count > MAX_EVENT_COUNT) {
        throw new RangeError(`saveSession: an event counts 1 to ${MAX_EVENT_COUNT}, got ${count}`);
      }
    }
    if (!Number.isInteger(xp) || xp < 0 || xp > MAX_XP) {
      throw new RangeError(`saveSession: xp is a whole number from 0 to ${MAX_XP}, got ${xp}`);
    }
    if (!Number.isFinite(minutes) || minutes < 0) {
      throw new RangeError(`saveSession: expected 0 or more minutes, got ${minutes}`);
    }

    news = false;
    const since = resultsLeft();
    forgetUnsaid();
    if (behind) state = undefined;
    const round = {
      reviews: [...reviews],
      results: [...results],
      events: [...events],
      xp,
      minutes,
      at,
    };
    const report: Checked = { state, on, reviews, results, events, xp, minutes, at, sessionId };
    const entry = leftBehind() ? null : note(sessionId, state, round);
    if (!entry) bare++;
    const answeredInTime = timed(entry);
    let stuck: Stuck = null;
    let sent: Awaited<ReturnType<typeof deliver>>;
    try {
      if (!leftBehind()) stuck = await sendHeld();
      sent = await sending(() => deliver(report, entry ? () => entry.state : undefined));
    } catch (e) {
      if (entry) entry.flying = false;
      changed();
      throw e;
    } finally {
      answeredInTime();
      if (!entry) {
        bare--;
        wake();
      }
    }
    // This one got through, so a held one the database said no to just before is counted.
    const refused = stuck?.refused && stuck !== counted ? stuck.sessionId : null;
    if (refused) counted = stuck;
    outcome = 'saved';
    if (entry) {
      answered(sessionId, entry, sent);
      remove(entry);
    }
    taken = false;
    for (const e of queue.filter((x) => !x.flying && x.id === refused)) {
      if (++e.refused >= TRIES) {
        delete e.round;
        outcome = null;
      }
      trim(e);
    }
    changed();
    // A contract is said on this round’s own result only, so not once that was left.
    const { award, contractsPaid } = sent;
    const here = since === resultsLeft();
    pay(award && here ? { ...award, contractsPaid } : award, here ? contractsPaid : undefined);
  };
  /** Builds a checked report's write from what the database holds now, and sends it. */
  const deliver = async (
    { state, on: marks, reviews, results, events, xp, minutes, at, sessionId }: Checked,
    stillHeld?: () => unknown,
  ) => {
    // One read per kind, then each answer builds on the one before it, in memory.
    const skillsUsed = [...new Set(results.map((r) => r.skill))];
    const [cards, learners, ...itemsBySkill] = await Promise.all([
      reviews.length
        ? store.reviewCards(id, [...new Set(reviews.map((r) => r.itemId))])
        : Promise.resolve(new Map<string, StoredCard>()),
      results.length ? store.skillRatings(id) : Promise.resolve(new Map<string, StoredRating>()),
      ...skillsUsed.map((skill) =>
        store.itemRatings(id, skill, [
          ...new Set(results.filter((r) => r.skill === skill).map((r) => r.itemId)),
        ]),
      ),
    ]);
    const items = new Map(skillsUsed.map((skill, i) => [skill, itemsBySkill[i] ?? new Map()]));

    const write: SessionWrite = {
      sessionId,
      state: state ?? null,
      reviews: [],
      results: [],
      xp,
      minutes: Math.round(Math.min(minutes, MAX_MINUTES)),
      events: events.map(({ kind, count = 1 }) => ({ kind, count })),
      on: marks,
    };
    // If the scheduler can't load (offline, or a new deploy removed the old file), the session
    // is still saved, without its review cards: losing those beats losing it all (review,
    // 2026-11-15).
    const loaded = reviews.length ? await loadScheduler().catch(() => null) : null;
    if (loaded) {
      const { scheduleReview } = loaded;
      for (const { itemId, grade } of reviews) {
        const review = scheduleReview(cards.get(itemId) ?? null, grade, at);
        cards.set(itemId, review.card);
        write.reviews.push({ itemId, review, reviewedAt: at });
      }
    }
    for (const { skill, itemId, score, itemSeed } of results) {
      const skillItems = items.get(skill) ?? new Map<string, StoredRating>();
      const rated = rateResult(
        learners.get(skill) ?? null,
        skillItems.get(itemId) ?? null,
        score,
        at,
        itemSeed,
      );
      learners.set(skill, rated.learner);
      skillItems.set(itemId, rated.item);
      write.results.push({ skill, itemId, score, learner: rated.learner, item: rated.item });
    }
    // The award is paid by the caller, outside the save: a HUD that fails to update mustn't make
    // a save the database applied count as failed.
    if (stillHeld && stillHeld() === undefined) write.state = null;
    return store.saveSession(id, write);
  };

  // Under the 10 s a loading screen waits before it says so, with room for the hall's own reads.
  const LOAD_WAIT_MS = 4_000;
  // A load waits for any save still on its way, so a door opened right after a run reads that
  // run's state, not the one before it (review, 2026-11-15). After LOAD_WAIT_MS it reads what
  // is queued, as when a send fails, and the sending goes on. `hold`: a screen will save on it.
  // A reading that outlives its door has no screen left: it touches neither `on` nor `behind`.
  const read = async (hold: boolean): Promise<State | null> => {
    void loadScheduler().catch(() => {});
    const all = saving;
    // A screen's effect asks before the hall's `catchUp`, in the same flush.
    await null;
    const mine = door;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      all,
      new Promise<void>((done) => {
        timer = setTimeout(done, LOAD_WAIT_MS);
      }),
    ]);
    clearTimeout(timer);
    // What the queue doesn't hold can only be read once it has arrived, or been given up on; one
    // sent while this load waits too. What was sent before it arrives with it, unless a send has
    // had no answer that long: `all` may never settle then.
    const waits = () => bare > givenUp.size + lateMinutes;
    if (waits()) {
      let arrived = false;
      void all.then(() => {
        arrived = true;
        wake();
      });
      const stuck = () => givenUp.size + lateMinutes + slowSends > 0;
      while (waits() || (!arrived && !stuck()))
        await new Promise<void>((done) => waking.push(done));
    }
    sync();
    const kept = queue.findLast((e) => e.state !== undefined);
    if (kept) {
      if (hold && mine === door) {
        on = [...givenUp].reduce(grown, grown(kept.on ?? [], kept.id));
        readDoor = mine;
      }
      return structuredClone(kept.state) as State;
    }
    // Found while this load waited, so it reads that progress: the screen is current.
    const late = behind;
    // One given up on may land during the read, which can't tell: it stays one to write over.
    const out = [...givenUp];
    const now = await store.loadState(id);
    if (hold && mine === door) {
      on = [...out, now.mark].slice(-MAX_MARKS);
      // Only a door's first reading: after it, the screen may still show what that one gave.
      if (late && readDoor !== mine) {
        behind = false;
        news = true;
        changed();
      }
      readDoor = mine;
    }
    return now.state as State | null;
  };

  return {
    subjectId: id,
    holdRound: () => holdRound(subject.place ?? id),
    holdUnsaved() {
      open++;
      tellOtherTabs();
      let released = false;
      return () => {
        if (released) return; // a second call would free another screen's hold
        released = true;
        open--;
        tellOtherTabs();
      };
    },
    async awardXP(amount) {
      if (!Number.isInteger(amount) || amount < 1 || amount > MAX_XP) {
        throw new RangeError(`awardXP: expected a whole number from 1 to ${MAX_XP}, got ${amount}`);
      }
      onAward(await store.record(id, amount, 0));
    },
    async recordPractice(minutes) {
      if (!Number.isFinite(minutes) || minutes < 0) {
        throw new RangeError(`recordPractice: expected 0 or more minutes, got ${minutes}`);
      }
      // A screen left open for hours counts as the most one call may report, so the rest of
      // the save (state, reviews, XP) isn't reported as failed (2026-11-04 QA review, B6).
      const whole = Math.round(Math.min(minutes, MAX_MINUTES));
      // Held and checked like a save: a step played again sends its minutes this way.
      if (whole <= 0) return;
      bare++;
      let late = false;
      const giveUp = setTimeout(() => {
        late = true;
        lateMinutes++;
        wake();
      }, SLOW_MS);
      const sent = sending(() => store.record(id, 0, whole)).finally(() => {
        clearTimeout(giveUp);
        bare--;
        if (late) lateMinutes--;
        wake();
      });
      onAward(await settle(sent));
    },
    saveSession(report) {
      const going = [...(report.reviews ?? [])]; // a copy: each save has its own entry
      onItsWay.add(going);
      return settle(saveSessionNow(report).finally(() => onItsWay.delete(going)));
    },
    progressSummary: () => store.summary(id),
    loadState: () => read(true),
    peek: () => read(false),
    async saveState(state, { keep = true } = {}) {
      if (state === null || typeof state !== 'object' || Array.isArray(state)) {
        throw new TypeError('saveState: state must be a plain object');
      }
      if (behind) throw new MovedOnError();
      news = false;
      const save = crypto.randomUUID();
      const marks = on;
      const entry = keep && !leftBehind() ? note(save, state) : null;
      if (!entry) {
        on = grown(on, save);
        bare++;
      }
      const stop = timed(entry);
      // A change that isn't kept holds a load back only so long: one that never answers would
      // otherwise stop every later try, the start test's too (#1907).
      const giveUp = entry
        ? undefined
        : setTimeout(() => {
            givenUp.add(save);
            wake();
          }, SLOW_MS);
      // What waited before this send: a round saved after it isn't older than this change.
      const older = new Set(queue);
      const sent = sending(() => store.saveState(id, state, { on: marks, id: save })).then(
        (said) => {
          if (entry) remove(entry);
          // A change that isn't kept still replaces the whole state: nothing older may follow it.
          else if (said.stateKept)
            queue
              .filter((e) => older.has(e) && !e.flying && e.state !== undefined)
              .forEach(dropState);
          if (answered(save, entry, said)) throw new MovedOnError();
        },
        (e: unknown) => {
          if (entry) entry.flying = false;
          throw e;
        },
      );
      await settle(
        sent.finally(() => {
          stop();
          clearTimeout(giveUp);
          if (!entry) {
            bare--;
            givenUp.delete(save);
            wake();
          }
        }),
      );
    },
    behind: () => behind,
    catchUp() {
      door++;
      if (!behind) return;
      behind = false;
      news = true;
      changed();
    },
    heard() {
      news = false;
      changed();
    },
    watchSaves(tell) {
      watchers.add(tell);
      tell(status());
      return () => void watchers.delete(tell);
    },
    saveNow,

    async recordReview(itemId, grade, at = new Date()) {
      checkItemId(itemId);
      const stored = (await store.reviewCards(id, [itemId])).get(itemId) ?? null;
      const { scheduleReview } = await loadScheduler();
      const review = scheduleReview(stored, grade, at);
      await store.saveReview(id, itemId, review, at);
      return statusOf(review.card);
    },
    async dueItems({ limit = 50, now = new Date(), only } = {}) {
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_DUE) {
        throw new RangeError(`dueItems: limit is 1 to ${MAX_DUE}, got ${limit}`);
      }
      // The ids go in the request's address: 200 keeps it well inside what servers accept.
      if (only && only.length > MAX_DUE_ONLY) {
        throw new RangeError(`dueItems: at most ${MAX_DUE_ONLY} items in only, got ${only.length}`);
      }
      only?.forEach(checkItemId);
      // A card in long-term review that falls due later today is due now: a word answered at
      // 21:00 with a day to wait comes back the next morning, not at 21:00 (review, 2026-11-15).
      const dayEnd = new Date(now);
      dayEnd.setHours(23, 59, 59, 999);
      // What waits to be saved isn't due (#1335), taken on both sides of the read as in
      // reviewStatus. That many more are asked for, so a page doesn't come back short.
      const before = unsavedReviews();
      const most = Math.min(MAX_DUE, limit + before.length);
      const cards = await store.dueCards(id, now, most, dayEnd, only);
      const waiting = new Set([...before, ...unsavedReviews()].map((r) => r.itemId));
      return cards.filter((c) => !waiting.has(c.itemId)).slice(0, limit);
    },
    async reviewStatus(itemIds) {
      itemIds.forEach(checkItemId);
      // Taken on both sides of the read: a save may land, fail or start while it runs.
      const before = unsavedReviews();
      const cards = await store.reviewCards(id, itemIds);
      const status = new Map([...cards].map(([item, card]) => [item, statusOf(card)]));
      // Offering one of these again would grade it twice: it's due at no time (the last date
      // there is) until it's saved.
      for (const { itemId } of [...before, ...unsavedReviews()])
        if (itemIds.includes(itemId))
          status.set(itemId, {
            phase: 'learning',
            reps: 1,
            lapses: 0,
            ...status.get(itemId),
            due: new Date(8.64e15),
            waiting: true,
          });
      return status;
    },
    async recordResult(skill, itemId, score, { at = new Date(), itemSeed } = {}) {
      checkSkill(skill);
      checkItemId(itemId);
      checkScore(score);
      checkSeed(itemSeed);
      const [learners, items] = await Promise.all([
        store.skillRatings(id),
        store.itemRatings(id, skill, [itemId]),
      ]);
      const rated = rateResult(
        learners.get(skill) ?? null,
        items.get(itemId) ?? null,
        score,
        at,
        itemSeed,
      );
      await store.saveResult(id, skill, itemId, score, rated.learner, rated.item);
      return { learner: toSkillRating(rated.learner, at), item: toSkillRating(rated.item, at) };
    },
    async skillRatings() {
      const now = new Date();
      const stored = await store.skillRatings(id);
      return new Map([...stored].map(([skill, r]) => [skill, toSkillRating(r, now)]));
    },
    async itemRatings(skill, itemIds) {
      checkSkill(skill);
      itemIds.forEach(checkItemId);
      if (itemIds.length > MAX_RATED_ITEMS) {
        throw new RangeError(`itemRatings: at most ${MAX_RATED_ITEMS} items at a time`);
      }
      const now = new Date();
      const stored = await store.itemRatings(id, skill, itemIds);
      return new Map([...stored].map(([item, r]) => [item, toSkillRating(r, now)]));
    },
    privateContent(source) {
      if (typeof source !== 'string' || !PACK_SOURCE.test(source)) {
        return Promise.reject(new RangeError(`Invalid content source: "${String(source)}"`));
      }
      if (!content) return Promise.reject(new Error('No content source in this app'));
      let pack = packs.get(source);
      if (!pack) {
        pack = content.pack(id, source);
        // A failed load isn't kept, so the next ask tries again.
        pack.catch(() => {
          packs.delete(source);
          named.delete(source);
        });
        packs.set(source, pack);
        named.set(
          source,
          pack.then(
            ({ items }) =>
              new Set(
                items.flatMap((i) =>
                  i.media.filter((m) => m.store === 'private').map((m) => m.path),
                ),
              ),
            // A pack that failed to load names nothing (its failure is the caller's to handle).
            () => new Set<string>(),
          ),
        );
      }
      return pack;
    },
    mediaUrl(path) {
      return checkedSource(path).then((source) => source.mediaUrl(path));
    },
    mediaUrls(paths) {
      if (paths.length > MAX_MEDIA_LINKS) {
        return Promise.reject(new RangeError(`mediaUrls: at most ${MAX_MEDIA_LINKS} at a time`));
      }
      const unique = [...new Set(paths)];
      return Promise.all(unique.map(checkedSource)).then(async ([source]) => {
        if (!source) return new Map<string, string>();
        if (source.mediaUrls) return source.mediaUrls(unique);
        const urls = await Promise.all(unique.map((p) => source.mediaUrl(p)));
        return new Map(unique.map((p, i) => [p, urls[i] ?? '']));
      });
    },
    transcribe(audio, use) {
      if (!speech) return Promise.reject(new SpeechError('not-set-up'));
      return speech.transcribe(audio, use);
    },
    recordingsChoice() {
      if (!choice) return Promise.reject(new SpeechError('not-set-up'));
      return choice.read();
    },
    setRecordingsChoice(on) {
      if (!choice) return Promise.reject(new SpeechError('not-set-up'));
      return choice.save(on);
    },
    partner(ask) {
      if (!partner) return Promise.reject(new PartnerError('not-set-up'));
      return partner.reply(ask);
    },
    voice(regular, text) {
      if (!partner) return Promise.reject(new PartnerError('not-set-up'));
      return partner.voice(regular, text);
    },
    voiceOn: () => partner?.voiceOn?.().catch(() => false) ?? Promise.resolve(false),
    finishPairs: (key) => sending(() => finishPairs(key)),
    rounds,
    wire,
  };
}
