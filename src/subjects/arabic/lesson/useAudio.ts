import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { newRecording } from '../../../core/audio.ts';
import { leftBehind } from '../../../core/auth/pageAccount.ts';
import { MEDIA_LINK_SECONDS } from '../../../core/content/privateContent.ts';
import { lessonNow, lessonTimeout } from '../../../core/pause.ts';
import type { SubjectApi } from '../../../core/subject.ts';

/** A cached link is fetched again a minute before it would expire. */
const REUSE_MS = (MEDIA_LINK_SECONDS - 60) * 1000;

/** Our own recordings are public files on this site: played as they are, never signed. */
const isOwnAudio = (path: string) => path.startsWith('/audio/');

/** At most this many links are asked for in one request. */
const BATCH = 100;

// A link a page left behind can't have is named as such: told as a failure it would blame the
// connection (#1146, #1373).
const named = (e: unknown): never => {
  if (!leftBehind()) throw e;
  throw new DOMException('This page is for another account', 'PageLeftError');
};

/**
 * Keeps signed links per path, renewing them before they expire (security review L1).
 * `prepare` asks for many at once (#124), so a session's recordings each play without a
 * request of their own first.
 */
export function linkCache(
  fetch: (path: string) => Promise<string>,
  now = () => Date.now(),
  fetchMany?: (paths: readonly string[]) => Promise<Map<string, string>>,
) {
  const links = new Map<string, { url: Promise<string>; at: number }>();
  const fresh = (path: string) => {
    const hit = links.get(path);
    return hit && now() - hit.at < REUSE_MS ? hit : null;
  };
  const one = (path: string): Promise<string> => {
    if (isOwnAudio(path)) return Promise.resolve(path);
    const hit = fresh(path);
    if (hit) return hit.url;
    const url = fetch(path).catch(named);
    url.catch(() => links.delete(path));
    links.set(path, { url, at: now() });
    return url;
  };
  one.prepare = (paths: readonly string[]) => {
    const wanted = [...new Set(paths)].filter((p) => !isOwnAudio(p) && !fresh(p));
    if (!fetchMany) return;
    for (let i = 0; i < wanted.length; i += BATCH) {
      const batch = wanted.slice(i, i + BATCH);
      const at = now();
      const many = fetchMany(batch);
      for (const path of batch) {
        // A path the batch didn't sign is asked for on its own.
        const url = many.then((m) => m.get(path) ?? fetch(path)).catch(named);
        url.catch(() => links.delete(path));
        links.set(path, { url, at });
      }
    }
  };
  /** A link whose recording wouldn't load: the next play asks for a new one. */
  one.forget = (path: string) => void links.delete(path);
  return one;
}

/** A recording with no result after this long is treated as one that couldn't play. */
export const STALL_MS = 10_000;

/**
 * The wait before `STALL_MS` is said runs from a card’s first try until something is heard,
 * however often Play is pressed meanwhile. `reset` once it has been said or settled.
 */
export function stallClock() {
  let since: { of: unknown; at: number } | null = null;
  return {
    wait(of: unknown, stall: () => void) {
      // A count that ran out with nothing said (its play was settled) is over too.
      if (!since || since.of !== of || lessonNow() - since.at >= STALL_MS)
        since = { of, at: lessonNow() };
      return lessonTimeout(stall, since.at + STALL_MS - lessonNow());
    },
    reset() {
      since = null;
    },
  };
}

/**
 * `overtaken`: a newer play took its turn, or the screen closed. `unsaved`: the page belongs to
 * another account and can save nothing, so it holds nothing back either. Neither is a failure.
 */
export type PlayResult = 'played' | 'failed' | 'blocked' | 'overtaken' | 'unsaved';

/**
 * Plays the deck's recordings by path: one at a time, the newest asked for, and none once the
 * screen has closed. Links are fetched once and renewed.
 * `upcoming` (a session's recordings) are signed together as soon as they're known.
 */
export function useAudio(api: SubjectApi, upcoming: readonly string[] = []) {
  const link = useRef<ReturnType<typeof linkCache> | null>(null);
  const playing = useRef<HTMLAudioElement | null>(null);
  const links = useCallback(() => {
    link.current ??= linkCache(
      (p) => api.mediaUrl(p),
      undefined,
      (ps) => api.mediaUrls(ps),
    );
    return link.current;
  }, [api]);
  const key = upcoming.join('\n');
  // A layout effect runs before any child's effect, so a question that plays as it opens finds
  // its link already asked for.
  useLayoutEffect(() => {
    if (key) links().prepare(key.split('\n'));
  }, [key, links]);
  // Each play takes a turn; a play whose link arrives after a newer play, or after the screen
  // has closed, stays silent (review, 2026-11-15).
  const turn = useRef(0);
  /** The card whose play is still waiting to sound. */
  const pending = useRef<unknown>(null);
  const clock = useRef(stallClock());
  useEffect(
    () => () => {
      turn.current += 1;
      playing.current?.pause();
      playing.current = null;
    },
    [],
  );
  const play = useCallback(
    async (path: string, onStall?: () => void, card: unknown = path): Promise<PlayResult> => {
      const mine = ++turn.current;
      pending.current = card;
      const stall = clock.current.wait(card, () => {
        if (mine !== turn.current) return;
        clock.current.reset();
        // “Try again” asks for a new link instead of waiting on this one.
        links().forget(path);
        onStall?.();
      });
      try {
        const url = await links()(path);
        if (mine !== turn.current) return 'overtaken';
        const audio = newRecording(url);
        playing.current?.pause();
        playing.current = audio;
        await audio.play();
        if (mine !== turn.current) return 'overtaken';
        clock.current.reset();
        return 'played';
      } catch (e) {
        const name = e instanceof Error || e instanceof DOMException ? e.name : '';
        if (mine !== turn.current || name === 'AbortError') return 'overtaken';
        clock.current.reset();
        if (name === 'PageLeftError') return 'unsaved';
        // The browser wants a tap first: nothing is wrong with the recording or the connection.
        if (name === 'NotAllowedError') return 'blocked';
        console.warn(`Couldn’t play ${path}`, e);
        links().forget(path);
        return 'failed';
      } finally {
        stall();
        if (mine === turn.current) pending.current = null;
      }
    },
    [links],
  );
  /** A card that goes takes its waiting play with it; one already sounding plays on. */
  const drop = useCallback((card: unknown) => {
    if (pending.current !== card) return;
    turn.current += 1;
    pending.current = null;
    playing.current?.pause();
  }, []);
  // Neither is called while rendering: the rule can’t tell attaching one to the other from calling it.
  // eslint-disable-next-line react-hooks/refs
  return useMemo(() => Object.assign(play, { drop }), [play, drop]);
}
