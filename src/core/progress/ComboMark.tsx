import { combosOf } from './combo.ts';

/** A quiet "Combo ×N" when the right answer just given completes a run of 5 (#787). Put it inside the answer's live region. */
export function ComboMark({ before }: { before: readonly boolean[] }) {
  const n = combosOf([...before, true]);
  return n > combosOf(before) ? <p className="arabic__combo">Combo ×{n}</p> : null;
}
