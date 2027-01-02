// The clockwork songbird (#1959): a short tune of our own, made in the browser.
import type { Chirp } from '../sound/citySound.ts';
import { tune } from '../sound/sound.ts';
import { useRound } from './round.ts';

const GAIN = 0.07;
const chirp = (at: number, dur: number, hz: number, to: number): Chirp => ({
  at,
  dur,
  hz,
  to,
  gain: GAIN,
});

/** Two rising calls, a trill, and a falling last note. Seconds and hertz. */
export const SONG: readonly Chirp[] = [
  chirp(0, 0.14, 2100, 2800),
  chirp(0.2, 0.14, 2100, 2800),
  chirp(0.44, 0.3, 3100, 2400),
  ...Array.from({ length: 8 }, (_, i) => chirp(0.95 + i * 0.09, 0.06, i % 2 ? 3300 : 2900, 3100)),
  chirp(1.85, 0.12, 2300, 2700),
  chirp(2.05, 0.12, 2600, 3200),
  chirp(2.3, 0.5, 3000, 1900),
];

/** How long the singing picture shows, whether or not it is heard. */
export const SONG_MS = 3000;

/** `singing` drives the picture. `start` does nothing while it sings. */
export function useSongbird() {
  const { running, start, stop } = useRound(SONG_MS, { begin: () => tune('clicks', SONG) });
  return { singing: running, start, stop };
}
