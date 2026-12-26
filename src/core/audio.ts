// One way to make sound for every subject. On iPhone, Safari treats web audio as "ambient" by
// default, so the ring/silent switch mutes it, and Morse tones go quiet with no hint why. Safari
// 16.4+ has the Audio Session API: asking for "playback" plays through the switch, like a music
// app. Other browsers don't have it (and don't need it), so it's feature-detected.

import { recording } from './sound/sound.ts';
import { lessonsPaused, onPause } from './pause.ts';

interface AudioSessionNavigator {
  audioSession?: { type: string };
}

const sessionOf = (nav: unknown) => (nav as AudioSessionNavigator | undefined)?.audioSession;

// While a recording holds the session (#1585), “playback” waits for it.
let recorders = 0;
let playbackWaits = false;

/** Asks the browser to treat our sound as playback, not ambient (iOS silent switch). */
export function preferPlayback(nav: unknown = globalThis.navigator): void {
  const session = sessionOf(nav);
  if (!session) return;
  if (recorders > 0) {
    playbackWaits = true;
    return;
  }
  try {
    session.type = 'playback';
  } catch {
    // An unknown value or a locked session: keep the browser's default.
  }
}

/**
 * Makes way for the microphone, which Safari refuses to a “playback” session (#1585). Call right
 * before asking for it; call what comes back once its tracks have stopped.
 */
export function holdForRecording(nav: unknown = globalThis.navigator): () => void {
  const session = sessionOf(nav);
  if (!session) return () => {};
  try {
    if (session.type === 'playback') {
      session.type = 'play-and-record';
      playbackWaits = true;
    }
  } catch (e) {
    console.warn('Couldn’t make way for the microphone', e);
  }
  recorders++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--recorders > 0 || !playbackWaits) return;
    playbackWaits = false;
    preferPlayback(nav);
  };
}

/**
 * If a context is still suspended (made a moment after the tap, as a drill's first sound is, which
 * iPhone Safari may refuse), the next tap or key press resumes it, so the sound starts instead of
 * staying silent (review, 2026-11-15).
 */
export function resumeOnGesture(ctx: AudioContext, target: EventTarget = globalThis): void {
  if (ctx.state !== 'suspended' || typeof target.addEventListener !== 'function') return;
  const events = ['pointerdown', 'keydown', 'touchend'] as const;
  const resume = () => {
    // A tap on the form over a paused lesson wakes nothing (#1555), but a live line.
    if (waits(ctx)) return;
    for (const e of events) target.removeEventListener(e, resume, true);
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  };
  for (const e of events) target.addEventListener(e, resume, true);
}

// What a paused lesson holds (#1555). A suspended context's clock stands still, so what is
// scheduled on it goes on exactly where it was.
const contexts = new Set<AudioContext>();
const held = new Set<AudioContext>();
const waking = new Set<AudioContext>();
const recordings = new Map<HTMLAudioElement, { hold(): void; release(): void }>();
/** Contexts with another player at the other end (the wire): a paused lesson holds none of them. */
const live = new WeakSet<AudioContext>();
const waits = (ctx: AudioContext) => lessonsPaused() && !live.has(ctx);

/** `ctx.resume()`, or, while lessons are paused, once they go on. */
export function wakeAudio(ctx: AudioContext): Promise<void> {
  if (waits(ctx)) {
    held.add(ctx);
    return Promise.resolve();
  }
  waking.add(ctx);
  return ctx.resume().finally(() => waking.delete(ctx));
}

function hold(ctx: AudioContext) {
  held.add(ctx);
  void ctx.suspend().catch((e: unknown) => console.warn('Couldn’t pause the sound', e));
}

onPause((paused) => {
  if (paused) {
    for (const ctx of contexts) {
      if (ctx.state === 'closed') contexts.delete(ctx);
      // One still waking reads as suspended, and would sound under the form.
      else if (ctx.state !== 'suspended' || waking.has(ctx)) hold(ctx);
    }
    for (const r of recordings.values()) r.hold();
    return;
  }
  for (const ctx of held) {
    if (ctx.state === 'closed') continue;
    void wakeAudio(ctx).catch((e: unknown) => console.warn('Couldn’t resume the sound', e));
    resumeOnGesture(ctx);
  }
  held.clear();
  for (const r of recordings.values()) r.release();
});

/**
 * A live audio context for sound you can hear, made after a tap or key press. `isLive` is for a
 * line with another player: it sounds on under the message form.
 */
export function newAudioContext(options?: AudioContextOptions, isLive = false): AudioContext {
  preferPlayback();
  const ctx = new AudioContext(options);
  for (const old of contexts) if (old.state === 'closed') contexts.delete(old);
  if (isLive) live.add(ctx);
  else contexts.add(ctx);
  resumeOnGesture(ctx);
  if (waits(ctx)) hold(ctx);
  return ctx;
}

/**
 * A recording (`sound/sound.ts`, at its slider's volume) that a paused lesson holds: it goes on from where it was, and one asked to
 * play meanwhile waits. Our own pause is never heard as a 'pause' event, which would read as
 * the recording's end; the screen's own `pause()` still is.
 */
export function newRecording(url: string): HTMLAudioElement {
  // At the voices' slider (#1531).
  const audio = recording(url);
  const play = audio.play.bind(audio);
  const pause = audio.pause.bind(audio);
  let holds = 0;
  let stops = 0;
  let unheard = 0;
  let goesOn = false;
  const waiting: (() => void)[] = [];
  const wake = () => waiting.splice(0).forEach((done) => done());
  const me = {
    hold() {
      if (audio.paused || audio.ended) return;
      holds++;
      unheard++;
      goesOn = true;
      pause();
    },
    release() {
      wake();
      if (!goesOn) return;
      goesOn = false;
      const before = [holds, stops];
      play().catch((e: unknown) => {
        if (holds !== before[0] || stops !== before[1]) return;
        console.warn('Couldn’t go on with a recording', e);
        audio.dispatchEvent(new Event('error'));
      });
    },
  };
  // Added first, so no listener after it hears our pause.
  audio.addEventListener?.('pause', (e) => {
    if (!unheard) return;
    unheard--;
    e.stopImmediatePropagation();
  });
  audio.addEventListener?.('ended', () => recordings.delete(audio));
  audio.play = async () => {
    recordings.set(audio, me);
    const mine = stops;
    for (;;) {
      if (lessonsPaused()) await new Promise<void>((done) => waiting.push(done));
      if (stops !== mine) throw new DOMException('Stopped while paused', 'AbortError');
      if (lessonsPaused()) continue;
      const before = holds;
      try {
        return await play();
      } catch (e) {
        // Our pause interrupting the start is not a failure: it is asked again after.
        if (holds === before || stops !== mine) throw e;
      }
    }
  };
  audio.pause = () => {
    const wasHeld = goesOn;
    goesOn = false;
    stops++;
    recordings.delete(audio);
    pause();
    // Already paused by us, the element says nothing: whoever waits for its end is told.
    if (wasHeld) audio.dispatchEvent(new Event('pause'));
    wake();
  };
  return audio;
}
