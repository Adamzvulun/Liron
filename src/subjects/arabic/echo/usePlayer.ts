import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { newAudioContext, newRecording, wakeAudio } from '../../../core/audio.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { linkCache, stallClock } from '../lesson/useAudio.ts';

/** What a play says on its way: it resolves only when the recording has ended. */
export interface PlayNews {
  /** It has started to sound (or the page was left behind and holds nothing back). */
  start?: () => void;
  /** The browser didn't start it by itself. */
  blocked?: () => void;
  /** Nothing STALL_MS after the first try of this recording. */
  stall?: () => void;
}

/**
 * How a play ended: `stopped` before it made a sound (nothing was heard and nothing is wrong),
 * `failed` when it couldn't play or is still not there after STALL_MS.
 */
export type Ending = 'played' | 'failed' | 'stopped';

/** How far to the right your own voice sits when you hear both together. */
export const MINE_PAN = 0.6;

/** Resolves once the element has played to the end (or was stopped, or failed). */
function whenDone(audio: HTMLAudioElement): Promise<void> {
  return new Promise((resolve) => {
    const done = () => resolve();
    audio.addEventListener('ended', done, { once: true });
    audio.addEventListener('pause', done, { once: true });
    audio.addEventListener('error', done, { once: true });
  });
}

/**
 * Shadowing's player (#194): the speaker at a chosen speed (the browser keeps the pitch), your
 * recording, or both at once with yours a little to the right. Each play stops the last one and
 * says when it has finished, so a recording can start and stop with the speaker.
 */
export function usePlayer(api: SubjectApi, upcoming: readonly string[] = []) {
  const link = useRef<ReturnType<typeof linkCache> | null>(null);
  const playing = useRef<HTMLAudioElement[]>([]);
  const ctx = useRef<AudioContext | null>(null);
  const links = useCallback(() => {
    link.current ??= linkCache(
      (p) => api.mediaUrl(p),
      undefined,
      (ps) => api.mediaUrls(ps),
    );
    return link.current;
  }, [api]);
  const key = upcoming.join('\n');
  useLayoutEffect(() => {
    if (key) links().prepare(key.split('\n'));
  }, [key, links]);

  // Each stop (and so each play) takes a turn. A play still waiting for its link when a newer
  // one starts, or when the screen closes, stays silent instead of playing over it (review,
  // 2026-11-15).
  const turn = useRef(0);
  /** Ends the wait of a play that hasn't sounded yet. */
  const waiting = useRef<(() => void) | null>(null);
  const clock = useRef(stallClock());
  const cut = useCallback(() => {
    waiting.current?.();
    waiting.current = null;
    turn.current += 1;
    for (const a of playing.current) a.pause();
    playing.current = [];
    return turn.current;
  }, []);
  /** Stop, Next and leaving: the 10 seconds start afresh. A new play only cuts the last one. */
  const stop = useCallback(() => {
    clock.current.reset();
    cut();
  }, [cut]);
  useEffect(
    () => () => {
      stop();
      void ctx.current?.close();
      ctx.current = null;
    },
    [stop],
  );

  /** False when a recording wouldn't play (not when the browser held back an autoplay). */
  const start = useCallback(async (audios: HTMLAudioElement[], mine: number, news?: PlayNews) => {
    if (mine !== turn.current) return true;
    playing.current = audios;
    const done = Promise.all(audios.map(whenDone));
    try {
      await Promise.all(audios.map((a) => a.play()));
      if (mine === turn.current) news?.start?.();
    } catch (e) {
      // No sound (the browser refused): the sentence is still on screen. A paused element that
      // never played fires no 'pause', so this doesn't wait for one (review, 2026-11-19).
      for (const a of audios) a.pause();
      // A newer play stopped this one mid-start (an AbortError): not a broken recording.
      if (mine !== turn.current) return true;
      const refused = e instanceof DOMException && e.name === 'NotAllowedError';
      if (refused) news?.blocked?.();
      return refused;
    }
    await done;
    return true;
  }, []);

  const speaker = useCallback(
    async (path: string, rate: number) => {
      const audio = newRecording(await links()(path));
      audio.playbackRate = rate;
      audio.preservesPitch = true;
      return audio;
    },
    [links],
  );

  /** The speaker at `rate`; resolves when it ends, is stopped unheard, or couldn't play. */
  const play = useCallback(
    (path: string, rate = 1, news?: PlayNews) => {
      const mine = cut();
      // The link or the recording may never arrive, so a stop or a stall answers for them.
      let end: (how: Ending) => void = () => {};
      const ended = new Promise<Ending>((resolve) => (end = resolve));
      waiting.current = () => end('stopped');
      const sounding = () => {
        if (mine === turn.current) waiting.current = null;
      };
      const stall =
        news?.stall &&
        clock.current.wait(path, () => {
          if (mine !== turn.current) return;
          clock.current.reset();
          // “Try again” asks for a new link instead of waiting on this one.
          links().forget(path);
          end('failed');
          news.stall?.();
        });
      const settled = () => stall?.();
      const run = async (): Promise<Ending> => {
        try {
          const ok = await start([await speaker(path, rate)], mine, {
            start: () => {
              settled();
              sounding();
              clock.current.reset();
              news?.start?.();
            },
            blocked: () => {
              settled();
              sounding();
              clock.current.reset();
              news?.blocked?.();
            },
          });
          // The next play asks for a new link, or “Try again” would load the same one.
          if (!ok) {
            clock.current.reset();
            links().forget(path);
          }
          return ok ? 'played' : 'failed';
        } catch (e) {
          // No link (offline): nothing to play, unless a newer play took over, or the page was left
          // behind by a switch and can save nothing anyway.
          const left = e instanceof Error && e.name === 'PageLeftError';
          if (mine === turn.current) clock.current.reset();
          if (left && mine === turn.current) news?.start?.();
          return mine !== turn.current || left ? 'played' : 'failed';
        } finally {
          settled();
        }
      };
      return Promise.race([run(), ended]);
    },
    [links, speaker, start, cut],
  );

  /** Your recording (a blob URL in this tab). */
  const playMine = useCallback(
    async (url: string) => {
      await start([newRecording(url)], cut());
    },
    [start, cut],
  );

  /** Both at once: the speaker in the middle, you a little to the right. */
  const together = useCallback(
    async (path: string, rate: number, url: string) => {
      const turnNow = cut();
      let theirs: HTMLAudioElement;
      try {
        theirs = await speaker(path, rate);
      } catch {
        return;
      }
      if (turnNow !== turn.current) return;
      const mine = newRecording(url);
      try {
        // Our own recording is same-origin, so it can go through a panner.
        ctx.current ??= newAudioContext();
        const pan = new StereoPannerNode(ctx.current, { pan: MINE_PAN });
        ctx.current.createMediaElementSource(mine).connect(pan).connect(ctx.current.destination);
        if (ctx.current.state === 'suspended') await wakeAudio(ctx.current);
      } catch {
        // No Web Audio: both still play, side by side in the middle.
      }
      await start([theirs, mine], turnNow);
    },
    [speaker, start, cut],
  );

  return { play, playMine, together, stop };
}
