// Numbers in Morse (#1964): the digits by the tone player, at the player’s own speed.
import type { NumberCard, SubjectNumbers } from '../../core/numbers.ts';
import type { SubjectApi } from '../../core/subject.ts';
import { codeFor } from './code.ts';
import { parseProgress, speedOf, unlockedChars } from './lesson/progress.ts';
import { PairCode } from './PairCode.tsx';
import { MorsePlayer } from './player.ts';
import '../../core/pairs/pairs.css';

/** The longest number met() lists: three digits, as a market price. */
const MOST = 999;

export function morseNumbers(api: SubjectApi, player = new MorsePlayer()): SubjectNumbers {
  return {
    async met() {
      const known = new Set<string>(unlockedChars(parseProgress(await api.peek())));
      return Array.from({ length: MOST }, (_, i) => i + 1).filter((n) =>
        [...String(n)].every((digit) => known.has(digit)),
      );
    },
    async cards(ns) {
      const speed = speedOf(parseProgress(await api.peek()));
      return ns.map((n): NumberCard => {
        const codes = [...String(n)].map((digit) => codeFor(digit) ?? '');
        return {
          n,
          written: codes.map((code, i) => <PairCode key={i} of={code} />),
          name: codes
            .map((code) => [...code].map((m) => (m === '-' ? 'dash' : 'dot')).join(' '))
            .join(', '),
          lang: 'en',
          dir: 'ltr',
          async play(stop) {
            const playback = await player.play(String(n), speed);
            // Stopped while the sound was still starting.
            if (stop.aborted) return playback.stop();
            stop.addEventListener('abort', () => playback.stop(), { once: true });
            await playback.done;
          },
        };
      });
    },
    wake() {
      void player.unlock().catch((e: unknown) => console.warn('Couldn’t wake the sound', e));
    },
    close: () => player.close(),
  };
}
