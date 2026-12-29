import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NEW_PROGRESS } from '../lesson/progress.ts';
import { scoreCopy } from '../lesson/score.ts';
import { MORSE_RANKS, morseMet } from '../ranks.ts';
import { decode, type Decoded, type Mark } from './decoder.ts';
import { applyDrill } from './drill.ts';
import { analyseFist } from './fist.ts';
import { Result } from './SendDrill.tsx';

/** K, keyed three times over, with these dots and dashes. */
function keyed(dit: number, dah: number): Decoded {
  let at = 0;
  const marks: Mark[] = [];
  for (let k = 0; k < 3; k++) {
    for (const ms of [dah, dit, dah]) {
      marks.push({ down: at, up: at + ms });
      at += ms + dit;
    }
    at += 2 * dit;
  }
  return decode(marks);
}

describe('the drill’s card (#1703)', () => {
  it('shows the speed the records keep, so it agrees with the Keyer', () => {
    const keyer = MORSE_RANKS.find((r) => r.id === 'keyer');
    if (!keyer) throw new Error('no Keyer');
    for (const decoded of [
      keyed(80, 240),
      // Long dashes: the dots alone say 15, the speed that is saved says 14.
      keyed(80, 280),
      // Saved whole, as 83 ms: the card rounds the same way.
      { ...keyed(80, 240), ditMs: 82.6 },
    ]) {
      const score = scoreCopy(['K'], ['K']);
      const fist = analyseFist(decoded);
      const card = renderToStaticMarkup(
        <Result
          stage={{ kind: 'result', text: 'K', decoded, score, fist, xp: 1 }}
          onAgain={() => {}}
        />,
      );
      const shown = Number(/ (\d+) wpm/.exec(card)?.[1]);
      const counts = morseMet(keyer, applyDrill(NEW_PROGRESS, decoded.ditMs))[1];
      expect([decoded.ditMs, shown >= 15]).toEqual([decoded.ditMs, counts]);
    }
  });
});
