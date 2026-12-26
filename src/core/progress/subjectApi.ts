import { leftBehind, tellLost } from '../auth/pageAccount.ts';
import {
  SUBJECT_ID,
  type ReviewStatus,
  type SessionReport,
  type SubjectApi,
  type SubjectInfo,
  MAX_DUE_ONLY,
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
  // The state of a save that didn't reach the database (offline, say), until one does. A door
  // opened meanwhile builds on it, so its next save keeps it, as the warning promises, instead of
  // starting again from older saved state (review, 2026-11-15). Kept only while the page is open.
  let unsaved: { state: object } | null = null;
  /** Sends a state to the database, remembering it if that fails. */
  const sending = async <T>(
    state: object | undefined,
    send: () => Promise<T>,
    keep = true,
  ): Promise<T> => {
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
      const done = await send();
      if (state !== undefined) unsaved = null;
      return done;
    } catch (e) {
      if (leftBehind()) return lost(e);
      if (state !== undefined && keep) unsaved = { state: structuredClone(state) };
      throw e;
    }
  };
  const settle = <T>(p: Promise<T>): Promise<T> => {
    const all = Promise.allSettled([saving, p]).then(() => {
      if (saving === all) onTheWay = false;
      tellOtherTabs();
    });
    saving = all;
    onTheWay = true;
    tellOtherTabs();
    return p;
  };
  /** A report that passed its checks, with its id and time fixed, so it can be sent again. */
  type Checked = Required<Omit<SessionReport<State>, 'state'>> & { state?: State };
  // The rest of a save that didn't get through: its XP, events, reviews and results. It goes again,
  // under its own session id, before the next save, so being offline for one run costs nothing:
  // the database applies a session once however often it's sent (ADR 0031). Without this, a run's
  // one-time moments (a passed trial's XP, the Signal Master's contact) were lost for good (review,
  // 2026-11-19). Kept only while the page is open. The rules (second review, 2026-11-19):
  // - Its state isn't sent again: `unsaved` and the next save carry newer state.
  // - Once a newer save has gone through, its reviews and ratings are dropped: rebuilt on newer
  //   cards with its older time, they would wind those cards back. Its XP and events still go.
  // - Only a refusal counts against it: a resend that fails while the new save then gets through.
  //   Being offline for many runs never drops it. Refused TRIES times, it's let go.
  // - The oldest are kept when there are too many: they hold the rewards that were lost first.
  // - Saves that start together share one resend, and a resend that hangs is given up on.
  let held: { report: Checked; refused: number }[] = [];
  // The reviews of saves still on their way. `saving` would tell too, but no round may wait for it.
  const onItsWay = new Set<Checked['reviews']>();
  const unsavedReviews = () => [...onItsWay, ...held.map((h) => h.report.reviews)].flat();
  // What a screen holds open and hasn't sent yet (a chat with no connection, InnChat).
  let open = 0;
  // A page left behind can save nothing, so a reload costs it nothing.
  // Every change to what is unsaved happens inside a save or `holdUnsaved`, which tell the other tabs.
  const tellOtherTabs = holdReloadWhile(
    () => !leftBehind() && (onTheWay || unsaved !== null || held.length > 0 || open > 0),
    subject.place ?? id, // only tests build one without a place
  );
  const HOLD_AT_MOST = 20;
  const TRIES = 3;
  const RESEND_WAIT_MS = 15_000;
  const TIMED_OUT = new Error('resend timed out');
  // What a resend ended on: the session refused (or slow), if one was. One object per resend,
  // so saves that shared it count its refusal once (third review, 2026-11-19).
  type Stuck = { sessionId: string; timedOut: boolean } | null;
  let resending: Promise<Stuck> | null = null;
  let counted: Stuck = null;
  /** Sends what's held, oldest first; answers the one that didn't go through, if one didn't. */
  const sendHeld = () =>
    (resending ??= (async (): Promise<Stuck> => {
      for (const h of [...held]) {
        const { sessionId } = h.report;
        let award: Award | null;
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          award = await Promise.race([
            deliver(h.report),
            new Promise<never>((_, no) => {
              timer = setTimeout(() => no(TIMED_OUT), RESEND_WAIT_MS);
            }),
          ]).finally(() => clearTimeout(timer));
        } catch (e) {
          return { sessionId, timedOut: e === TIMED_OUT };
        }
        // By session id: a save that got through meanwhile rebuilt the list.
        held = held.filter((x) => x.report.sessionId !== sessionId);
        pay(award);
      }
      return null;
    })().finally(() => (resending = null)));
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

    const report: Checked = { state, reviews, results, events, xp, minutes, at, sessionId };
    const stuck = leftBehind() ? null : await sendHeld();
    let award: Award | null;
    try {
      award = await sending(state, () => deliver(report));
    } catch (e) {
      if (held.length < HOLD_AT_MOST)
        held = [...held, { report: { ...report, state: undefined }, refused: 0 }];
      throw e;
    }
    // This one got through. A held one that failed just before it was refused, not offline (a
    // resend that was only slow isn't counted); and what's still held is older than the cards it
    // just wrote.
    const refused = stuck && !stuck.timedOut && stuck !== counted ? stuck.sessionId : null;
    if (refused) counted = stuck;
    held = held
      .map((h) => (h.report.sessionId === refused ? { ...h, refused: h.refused + 1 } : h))
      .filter((h) => h.refused < TRIES)
      .map((h) => ({ ...h, report: { ...h.report, reviews: [], results: [] } }));
    pay(award);
  };
  /** Builds a checked report's write from what the database holds now, and sends it. */
  const deliver = async ({
    state,
    reviews,
    results,
    events,
    xp,
    minutes,
    at,
    sessionId,
  }: Checked): Promise<Award | null> => {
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
      if (whole > 0) onAward(await settle(sending(undefined, () => store.record(id, 0, whole))));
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
      return saving.then(() =>
        unsaved
          ? (structuredClone(unsaved.state) as State)
          : (store.loadState(id) as Promise<State | null>),
      );
    },
    async saveState(state, { keep = true } = {}) {
      if (state === null || typeof state !== 'object' || Array.isArray(state)) {
        throw new TypeError('saveState: state must be a plain object');
      }
      await settle(sending(state, () => store.saveState(id, state), keep));
    },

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
