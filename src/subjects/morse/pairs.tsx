// Morse's cards for Pairs (#1913): a character you have learned, and its taps.
import { shuffled, type Pair } from '../../core/pairs/rules.ts';
import { PairCode } from './PairCode.tsx';
import { charLabel, codeFor, MARK_NAMES } from './code.ts';
import { charWpmOf, unlockedChars, type MorseProgress } from './lesson/progress.ts';
import type { MorsePlayer } from './player.ts';

export const PAIRS = 6;
export const FEWEST = 4;

/** How many more characters Pairs needs; 0 when it can be played. */
export const missingChars = (p: MorseProgress) => Math.max(0, FEWEST - unlockedChars(p).length);

export const fewLine = (missing: number) =>
  `Pairs needs ${FEWEST} letters. Learn ${missing} more in Lessons.`;

/** One character’s card pair: its taps, and the character. */
export function morsePair(char: string, player: Pick<MorsePlayer, 'play'>, charWpm: number): Pair {
  const code = codeFor(char) ?? '';
  return {
    id: char,
    async play(stop) {
      const playback = await player.play(char, { charWpm });
      // Stopped while the sound was still starting.
      if (stop.aborted) return playback.stop();
      stop.addEventListener('abort', () => playback.stop(), { once: true });
      await playback.done;
    },
    sign: char,
    lang: 'en',
    dir: 'ltr',
    written: <PairCode of={code} />,
    under: MARK_NAMES[char],
    signName: charLabel(char),
    writtenName: [...code].map((mark) => (mark === '-' ? 'dash' : 'dot')).join(' '),
  };
}

/** Up to six pairs picked at random from the characters learned, at the player's own speed. */
export function morsePairs(
  p: MorseProgress,
  player: Pick<MorsePlayer, 'play'>,
  random: () => number = Math.random,
): Pair[] {
  const charWpm = charWpmOf(p);
  return shuffled(unlockedChars(p), random)
    .slice(0, PAIRS)
    .map((char) => morsePair(char, player, charWpm));
}
