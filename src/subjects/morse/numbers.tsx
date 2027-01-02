// Numbers in Morse (#1964): the digits by the tone player, at the player’s own speed.
import type { NumberCard, SubjectNumbers } from '../../core/numbers.ts';
import type { SubjectApi } from '../../core/subject.ts';
import { codeFor, MORSE_CHARS } from './code.ts';
import { parseProgress, speedOf, unlockedChars } from './lesson/progress.ts';
import { PairCode } from './PairCode.tsx';
import { MorsePlayer } from './player.ts';
import '../../core/pairs/pairs.css';

/** The longest number met() lists: three digits, as a market price. */
const MOST = 999;

/** The digits in the order the tower teaches them. */
const DIGITS = MORSE_CHARS.map((c) => c.char).filter((c) => /\d/.test(c));
/** The lesson that brings a character: two are open before Lesson 1. */
const lessonOf = (char: string) => MORSE_CHARS.findIndex((c) => c.char === char);

export function morseNumbers(api: SubjectApi, player = new MorsePlayer()): SubjectNumbers {
  return {
    async met() {
      const known = new Set<string>(unlockedChars(parseProgress(await api.peek())));
      return Array.from({ length: MOST }, (_, i) => i + 1).filter((n) =>
        [...String(n)].every((digit) => known.has(digit)),
      );
    },
    async lacks(count) {
      const raw = await api.peek();
      const open = new Set<string>(unlockedChars(parseProgress(raw)));
      const known = DIGITS.filter((d) => open.has(d));
      // How many digits make that many numbers of one to three of them.
      let digits = 1;
      while (digits + digits ** 2 + digits ** 3 < count) digits++;
      const [first, ...rest] = DIGITS.filter((d) => !open.has(d))
        .slice(0, digits - known.length)
        .map((d) => [d, lessonOf(d)] as const);
      const comes = first
        ? ` The ${first[0]} comes in Lesson ${first[1]}${rest.map(([d, n]) => `, and the ${d} in Lesson ${n}`).join('')}.`
        : '';
      return {
        need: `In Morse, ${digits} digits.`,
        have: `You know ${known.length ? `the ${known.join(' and the ')}` : 'none yet'}.${comes}`,
        href: '/signal-tower',
        go: 'To the Signal Tower',
        started: raw !== null,
      };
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
          async play(stop, started) {
            const playback = await player.play(String(n), speed);
            // Stopped while the sound was still starting.
            if (stop.aborted) return playback.stop();
            started?.();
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
