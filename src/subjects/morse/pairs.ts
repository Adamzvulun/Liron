// Morse's cards for Pairs (#1913): a character you have learned, and its taps.
import { shuffled, type Pair } from '../../core/pairs/rules.ts';
import { charLabel, codeFor } from './code.ts';
import { charWpmOf, unlockedChars, type MorseProgress } from './lesson/progress.ts';
import type { MorsePlayer } from './player.ts';

export const PAIRS = 6;
export const FEWEST = 4;

/** How many more characters Pairs needs; 0 when it can be played. */
export const missingChars = (p: MorseProgress) => Math.max(0, FEWEST - unlockedChars(p).length);

/** Up to six pairs picked at random from the characters learned, at the player's own speed. */
export function morsePairs(
  p: MorseProgress,
  player: Pick<MorsePlayer, 'play'>,
  random: () => number = Math.random,
): Pair[] {
  const charWpm = charWpmOf(p);
  return shuffled(unlockedChars(p), random)
    .slice(0, PAIRS)
    .map((char) => {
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
        written: code,
        signName: charLabel(char),
        writtenName: [...code].map((mark) => (mark === '-' ? 'dash' : 'dot')).join(' '),
      };
    });
}
