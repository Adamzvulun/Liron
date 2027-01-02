// How loud each kind of sound is, and the city's own sounds (task 4.6, docs/design/sound.md): a click when you press something, chimes
// for rewards, and a quiet bed of sound in each place. This part loads with the square and is
// small: the volumes, and the rule that nothing plays before the player's first tap. The
// synthesizer itself (citySound.ts) loads when a sound is first wanted after that tap.
//
// The halls are left out on purpose: their sounds are the lessons, and a click over a Morse
// character would get in the way of hearing it.

import { useSyncExternalStore } from 'react';
import type { Chirp } from './citySound.ts';

export type Cue = 'tap' | 'reward' | 'levelUp' | 'step';
/** The places with a bed of sound; the halls have none. */
export type Ambient = 'square' | 'house' | 'market' | 'board';

/**
 * What has a volume of its own, on this device (#1531). `voices`: recordings and songs. `tones`:
 * keyed tones and their noise. `clicks`: presses and chimes. `places`: each place's bed.
 */
export type Volume = 'voices' | 'tones' | 'clicks' | 'places';
const DEFAULT_VOLUMES: Record<Volume, number> = {
  voices: 100,
  tones: 100,
  clicks: 100,
  places: 0,
};
const KEY = 'waymark:sound';
type Chosen = Partial<Record<Volume, number>>;

/** Only what was chosen; a value that isn't one of the slider's steps counts as never chosen. */
function read(): Chosen {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
    const out: Chosen = {};
    // The two switches this replaced: clicks turned off, the places turned on.
    if (raw?.effects === false) out.clicks = 0;
    if (raw?.ambient === true) out.places = 100;
    for (const kind of Object.keys(DEFAULT_VOLUMES) as Volume[]) {
      const v = raw?.[kind];
      if (typeof v === 'number' && v >= 0 && v <= 100 && v % 10 === 0) out[kind] = v;
    }
    return out;
  } catch {
    return {};
  }
}

let chosen = read();
let percents = { ...DEFAULT_VOLUMES, ...chosen };
const listeners = new Set<() => void>();

/** Each slider's percent. */
export const volumes = () => percents;

/** How loud a kind is now, as a share of its full level: the slider's percent, squared. */
export const loudness = (kind: Volume) => (percents[kind] / 100) ** 2;

/** `loudness`, or null while the player has never chosen one: for a player with its own volume. */
export const chosenLoudness = (kind: Volume) => (kind in chosen ? loudness(kind) : null);

/** Moves a slider; it stays across reloads. */
export function setVolume(kind: Volume, percent: number) {
  chosen = { ...chosen, [kind]: percent };
  percents = { ...DEFAULT_VOLUMES, ...chosen };
  try {
    localStorage.setItem(KEY, JSON.stringify(chosen));
  } catch {
    // Private browsing: the choice holds until the page closes.
  }
  for (const l of listeners) l();
  follow();
}

export function useVolumes(): Record<Volume, number> {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, volumes);
}

/** A recording at the voices' volume. Set on the element: it is never led through Web Audio here. */
export function recording(url: string): HTMLAudioElement {
  const audio = new Audio(url);
  audio.volume = loudness('voices');
  return audio;
}

/** Whether this device ignores a page's volume for recordings (iPhone). */
export function volumeLocked(): boolean {
  try {
    return document.createElement('audio').matches(':volume-locked');
  } catch {
    return false; // A browser that doesn't know the question lets the page set it.
  }
}

/** Sends `node` to the speakers at a kind's level, and returns the last node, to disconnect. */
export function toSpeakers(node: AudioNode, context: BaseAudioContext, kind: Volume): AudioNode {
  const level = loudness(kind);
  // At full the chain is as it always was.
  if (level === 1) {
    node.connect(context.destination);
    return node;
  }
  const gain = context.createGain();
  gain.gain.value = level;
  node.connect(gain);
  gain.connect(context.destination);
  return gain;
}

type Synth = typeof import('./citySound.ts');
let synth: Promise<Synth> | null = null;
let place: Ambient | null = null;
/** Has the player tapped or pressed a key on this page? Nothing plays before. */
let tapped = false;

/** Starts the synthesizer the first time a sound is wanted, after the first tap. */
function wake(): Promise<Synth> {
  // A load that fails (a stale chunk after a deploy, no Web Audio) is forgotten, so the next
  // tap tries again instead of every later sound failing (review, 2026-11-19).
  synth ??= import('./citySound.ts')
    .then((s) => {
      s.start();
      s.apply(place);
      return s;
    })
    .catch((e: unknown) => {
      synth = null;
      throw e;
    });
  return synth;
}

/** Starts, swaps or stops the bed of sound to match the volume and the place. */
function follow() {
  if (synth) synth.then((s) => s.apply(place)).catch(() => {});
  else if (tapped && loudness('places') && place) wake().catch(() => {});
}

/** True once a sound has been wanted on this page (and the synthesizer made). */
export const awake = () => synth !== null;

/** Plays a cue, if clicks aren't off and the player has tapped since the page opened. */
export function cue(kind: Cue) {
  if (!loudness('clicks') || !tapped) return;
  wake()
    .then((s) => s.cue(kind))
    .catch(() => {});
}

/**
 * Plays the house’s own notes (the songbird, the telegraph), unless the kind is off or the player
 * hasn’t tapped yet. Returns what stops them, also before the synthesizer has arrived.
 */
export function tune(kind: 'clicks' | 'tones', list: readonly Chirp[]): () => void {
  let stopped = false;
  let stop: (() => void) | undefined;
  if (loudness(kind) && tapped)
    wake()
      .then((s) => {
        if (!stopped) stop = s.notes(kind, list);
      })
      .catch((e: unknown) => console.warn('Couldn’t play the sound', e));
  return () => {
    stopped = true;
    stop?.();
  };
}

/**
 * A short sample of a kind at its new level, as its slider is let go. Voices have none: there is
 * no recording at hand without a download.
 */
export function sample(kind: Volume) {
  if (kind === 'voices' || !loudness(kind) || !tapped) return;
  wake()
    .then((s) => s.sample(kind))
    .catch(() => {});
}

/** The bed of sound for where the player is now (null for none). */
export function setAmbient(next: Ambient | null) {
  place = next;
  follow();
}

/** What a press on this element sounds like: a click, unless it's in a hall or not pressable. */
export function pressSound(target: EventTarget | null): Cue | null {
  const el = target as Partial<Element> | null;
  if (typeof el?.closest !== 'function') return null;
  const pressed = el.closest(
    'button, a[href], [role="button"], summary, input[type="checkbox"], input[type="radio"]',
  );
  if (!pressed || pressed.closest('[data-sound="quiet"]')) return null;
  if ((pressed as Partial<HTMLButtonElement>).disabled === true) return null;
  return 'tap';
}

/**
 * Listens for the player's taps and key presses: the first one allows sound on this page, and
 * each press of a button or link in the city clicks. The synthesizer is made only when a sound
 * is wanted, so a tap inside a hall makes none. Returns a function that stops listening.
 */
export function armSound(doc: Document = document): () => void {
  const first = () => {
    tapped = true;
    follow();
  };
  const press = (e: Event) => {
    tapped = true;
    const kind = pressSound(e.target);
    if (kind) cue(kind);
  };
  doc.addEventListener('pointerdown', first, true);
  doc.addEventListener('keydown', first, true);
  doc.addEventListener('click', press, true);
  return () => {
    doc.removeEventListener('pointerdown', first, true);
    doc.removeEventListener('keydown', first, true);
    doc.removeEventListener('click', press, true);
  };
}

/** For tests: back to a fresh page. */
export function resetSoundForTests() {
  chosen = read();
  percents = { ...DEFAULT_VOLUMES, ...chosen };
  synth = null;
  place = null;
  tapped = false;
}
