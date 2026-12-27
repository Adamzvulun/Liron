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
import { changeKept, readKept, type Kept } from './unsavedStore.ts';
import { rateResult, toSkillRating } from '../rating/ratings.ts';
import type { Award, ProgressStore, SessionWrite } from './store.ts';
import type { ContentSource } from '../content/privateContent.ts';
import { PartnerError, type PartnerSource } from '../partner.ts';
import { NO_ROUNDS, type RoundsApi } from '../fellowship/challenges.ts';
import type { WireApi } from '../fellowship/wire.ts';
import { NO_WIRE } from '../fellowship/liveLinks.ts';
import { SpeechError, type SpeechSource } from '../speech.ts';
import { holdReloadWhile, holdRound } from '../staleTab.ts';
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

/** The same saved data, whatever order its keys are in: the database reorders them. */
const same = (a: unknown, b: unknown) => sorted(a) === sorted(b);
const sorted = (value: unknown) =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1)))
      : v,
  );

/** A short mark of a state, to know it again (FNV-1a). */
const mark = (state: unknown) => {
  let h = 0x811c9dc5;
  for (const c of sorted(state)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return (h >>> 0).toString(36);
};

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
  // Saves still on their way; a load waits for them (see loadState).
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
  type Checked = Required<Omit<SessionReport<State>, 'state'>> & { state?: State };

  // What hasn't reached the database: each save from before it is sent until it got through, and
  // on the device too, for this page's account, so closing the page loses nothing (#1698,
  // ADR 0076). A round goes again under its own session id, before the next save, when the
  // connection is back, on demand and at the next visit; the database applies a session once
  // however often it's sent (ADR 0031). Without this, a run's one-time moments (a passed trial's
  // XP, the Signal Master's contact) were lost for good (review, 2026-11-19). The rules:
  // - Only the newest save's state is kept: it holds what the older ones did. A door opened
  //   meanwhile builds on it (review, 2026-11-15).
  // - Sent late, it goes out only if the database still has the state it was built on, as it
  //   replaces the whole of it. Otherwise newer progress wins: the XP and events alone go.
  // - Once a newer save has gone through, an older one's reviews and ratings are dropped: rebuilt
  //   on newer cards with its older time, they would wind those cards back. Its XP and events go.
  // - Only a refusal counts against it: a resend that fails while the new save then gets through.
  //   Being offline for many runs never drops it. Refused TRIES times, it's let go.
  // - Every one is held; a full device is the only limit, and then the page holds it.
  // - Saves that start together share one resend, and a resend that hangs is given up on.
  // `unchecked`: its state was built on a waiting one the database was never compared with, so it
  // is compared before it goes.
  type Waiting = Kept & {
    stored: boolean;
    flying: boolean;
    unchecked?: boolean;
    movedOn?: boolean;
  };
  let queue: Waiting[] = [];
  // A state gave way to another device's: the screens open here still hold the old progress, so
  // until one opens afresh (`catchUp`) no state, review or result of theirs is saved.
  let behind = false;
  /** They have caught up, and nothing has been played since: the player is told. */
  let news = false;
  /** Whether the last to leave was taken by another tab, sent or signed out. */
  let taken = false;
  /** What the database last gave or took here; unknown until it has. */
  let server: object | null | undefined;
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
  const TIMED_OUT = new Error('resend timed out');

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
    delete e.base;
    trim(e);
  };
  /** Its reviews and ratings are older than what the database holds now. */
  const dropCards = (e: Waiting) => {
    if (e.round) e.round = { ...e.round, reviews: [], results: [] };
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
      delete e.base;
      Object.assign(e, kept);
    }
  };
  /** Notes a save that is about to be sent, here and on the device. */
  const note = (entryId: string, state: State | undefined, round?: Kept['round']) => {
    const older = queue.findLast((e) => e.state !== undefined);
    if (!round && state === undefined) return null;
    const base = older ? older.base : server;
    const own = older?.state && [...(older.own ?? []), mark(older.state)];
    const entry: Waiting = {
      id: entryId,
      subject: id,
      refused: 0,
      ...(round && { round }),
      ...(state !== undefined && { state: structuredClone(state) as Record<string, unknown> }),
      ...(state !== undefined && base !== undefined && { base: base as Kept['base'] }),
      ...(state !== undefined && own && { own }),
      stored: false,
      flying: true,
      ...(state !== undefined &&
        older &&
        (!older.flying || older.unchecked) && { unchecked: true }),
    };
    const olds = state === undefined ? [] : queue.filter((e) => e.state !== undefined);
    for (const e of olds) {
      delete e.state;
      delete e.base;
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
            delete rest.base;
            delete rest.own;
            return rest;
          })
          .filter((x) => x.round || x.state),
        entry,
      ]);
    changed();
    return entry;
  };
  /** The database has `state` now, so what is newer was built on it. */
  const took = (state: object) => {
    server = structuredClone(state);
    for (const e of queue) {
      if (e.state === undefined) continue;
      e.base = server as Kept['base'];
      persist(e);
    }
  };

  // What a resend ended on: the one refused (or slow), if one was. One object per resend,
  // so saves that shared it count its refusal once (third review, 2026-11-19).
  type Stuck = { sessionId: string; timedOut: boolean } | null;
  let resending: Promise<Stuck> | null = null;
  let counted: Stuck = null;
  const inTime = <T>(p: Promise<T>): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([
      p,
      new Promise<never>((_, no) => {
        timer = setTimeout(() => no(TIMED_OUT), RESEND_WAIT_MS);
      }),
    ]).finally(() => clearTimeout(timer));
  };
  /** Before a waiting state goes out: drops it if the database moved on, and answers whether. */
  const compare = async (head: Waiting): Promise<boolean> => {
    const now = await inTime(store.loadState(id));
    if (head.state === undefined) return false; // a newer save took over meanwhile
    server = structuredClone(now);
    if (same(now, head.state)) {
      outcome = 'saved'; // nothing to add
      dropState(head);
      return false;
    }
    if (head.base === undefined ? now === null : same(now, head.base)) return false;
    if (now !== null && head.own?.includes(mark(now))) return false;
    for (const e of queue.filter((x) => !x.flying || x === head)) {
      // The older rounds' cards and ratings; the one being sent now was just played.
      if (!e.flying) dropCards(e);
      e.movedOn = true;
      dropState(e);
    }
    behind = true;
    return true;
  };
  /** Compares a new save that is owed it, after any resend already on its way. */
  const check = async (entry: Waiting) => {
    await resending;
    await compare(entry);
    delete entry.unchecked;
  };
  /** Sends what waits, oldest first; answers the one that didn't go through, if one didn't. */
  const sendHeld = () =>
    (resending ??= (async (): Promise<Stuck> => {
      // A newer save is still being compared: nothing older goes before that.
      if (queue.some((e) => e.flying && e.unchecked)) return null;
      sync();
      const head = queue.findLast((e) => !e.flying && e.state !== undefined);
      if (head) {
        try {
          await compare(head);
        } catch (e) {
          console.error('Waymark: not sent yet', e);
          return { sessionId: head.id, timedOut: true }; // a read that failed refuses nothing
        }
      }
      for (const entry of queue.filter((e) => !e.flying)) {
        if (!queue.includes(entry)) continue;
        const { id: sessionId, round } = entry;
        const state = entry.state as State | undefined;
        let wrote: object | undefined = state; // what did go
        let award: Award | null = null;
        try {
          // Read again just before the write: a newer save may have dropped it meanwhile.
          if (round)
            award = await inTime(
              deliver({ ...round, state, sessionId }, () => (wrote = entry.state)),
            );
          else if (state !== undefined) await inTime(store.saveState(id, state));
        } catch (e) {
          console.error('Waymark: not sent yet', e);
          return { sessionId, timedOut: e === TIMED_OUT };
        }
        outcome = 'saved';
        taken = false;
        remove(entry);
        if (wrote !== undefined) took(wrote);
        changed();
        pay(award);
      }
      changed();
      return null;
    })().finally(() => (resending = null)));
  const saveNow = () => settle(sendHeld()).then(() => {});
  const paid = (award: Award | null) => {
    if (award) onAward(award);
  };
  /** Pays an applied save's award; a failure showing it doesn't make the save count as failed. */
  const pay = (award: Award | null) => {
    try {
      paid(award);
    } catch (e) {
      console.error('Waymark: showing an award failed', e);
    }
  };
  // At the next visit, once the page has its account, what was kept for it goes out. A load
  // waits for that, as it waits for any save.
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
    if (behind) {
      state = undefined;
      reviews = [];
      results = [];
    }
    const report: Checked = { state, reviews, results, events, xp, minutes, at, sessionId };
    const round = {
      reviews: [...reviews],
      results: [...results],
      events: [...events],
      xp,
      minutes,
      at,
    };
    const entry = leftBehind() ? null : note(sessionId, state, round);
    if (!entry) bare++;
    let stuck: Stuck = null;
    let wrote: object | undefined = state; // what did go
    let award: Award | null;
    try {
      if (!leftBehind()) {
        if (entry?.unchecked) await sending(() => check(entry));
        stuck = await sendHeld();
      }
      award = await sending(() => deliver(report, entry ? () => (wrote = entry.state) : undefined));
    } catch (e) {
      if (entry) entry.flying = false;
      changed();
      throw e;
    } finally {
      if (!entry) bare--;
    }
    // This one got through. A held one that failed just before it was refused, not offline (a
    // resend that was only slow isn't counted); and what's still held is older than the cards it
    // just wrote.
    const refused = stuck && !stuck.timedOut && stuck !== counted ? stuck.sessionId : null;
    if (refused) counted = stuck;
    outcome = 'saved';
    if (entry) remove(entry);
    taken = false;
    if (wrote !== undefined) took(wrote);
    for (const e of queue.filter((x) => !x.flying)) {
      if (e.id === refused) e.refused++;
      dropCards(e);
      if (e.refused >= TRIES) {
        delete e.round;
        outcome = null;
      }
      trim(e);
    }
    changed();
    pay(award);
  };
  /** Builds a checked report's write from what the database holds now, and sends it. */
  const deliver = async (
    { state, reviews, results, events, xp, minutes, at, sessionId }: Checked,
    stillHeld?: () => unknown,
  ): Promise<Award | null> => {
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
    return (await store.saveSession(id, write)).award;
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
      const sent = sending(() => store.record(id, 0, whole)).finally(() => bare--);
      onAward(await settle(sent));
    },
    saveSession(report) {
      const going = [...(report.reviews ?? [])]; // a copy: each save has its own entry
      onItsWay.add(going);
      return settle(saveSessionNow(report).finally(() => onItsWay.delete(going)));
    },
    progressSummary: () => store.summary(id),
    // A load waits for any save still on its way, so a door opened right after a run reads that
    // run's state, not the one before it, and can't save over it (review, 2026-11-15).
    loadState: () => {
      void loadScheduler().catch(() => {});
      return saving.then(async () => {
        sync();
        const kept = queue.findLast((e) => e.state !== undefined);
        if (kept) return structuredClone(kept.state) as State;
        const now = (await store.loadState(id)) as State | null;
        server = structuredClone(now);
        return now;
      });
    },
    async saveState(state, { keep = true } = {}) {
      if (state === null || typeof state !== 'object' || Array.isArray(state)) {
        throw new TypeError('saveState: state must be a plain object');
      }
      if (behind) throw new MovedOnError();
      news = false;
      // A setting that isn't kept can stand on a waiting state too.
      const older = queue.findLast((e) => e.state !== undefined && !e.flying);
      const entry = keep && !leftBehind() ? note(crypto.randomUUID(), state) : null;
      if (!entry) bare++;
      let went = false;
      const sent = sending(async () => {
        if (entry?.unchecked) await check(entry);
        else await resending;
        if (!entry && older) {
          // A resend may have found it first: the mark says so.
          await compare(older);
          if (older.movedOn) throw new MovedOnError();
        }
        // Gone: newer progress elsewhere, or a newer save here that carries it.
        if (entry && entry.state === undefined) return;
        went = true;
        await store.saveState(id, state);
      }).then(
        () => {
          if (entry) remove(entry);
          // A change that isn't kept still replaces the whole state: nothing older may follow it.
          else queue.filter((e) => !e.flying && e.state !== undefined).forEach(dropState);
          if (went) took(state);
        },
        (e: unknown) => {
          if (entry) entry.flying = false;
          throw e;
        },
      );
      await settle(
        sent.finally(() => {
          if (!entry) bare--;
        }),
      );
    },
    behind: () => behind,
    catchUp() {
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
    partner(ask) {
      if (!partner) return Promise.reject(new PartnerError('not-set-up'));
      return partner.reply(ask);
    },
    voice(regular, text) {
      if (!partner) return Promise.reject(new PartnerError('not-set-up'));
      return partner.voice(regular, text);
    },
    voiceOn: () => partner?.voiceOn?.().catch(() => false) ?? Promise.resolve(false),
    rounds,
    wire,
  };
}
