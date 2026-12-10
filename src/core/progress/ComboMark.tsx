import { comboAt } from './combo.ts';

/** A quiet "Combo ×N" when the right answer just given completes a paid run of 5 (#787). Put it inside the answer's live region. */
export function ComboMark({ before }: { before: readonly boolean[] }) {
  const n = comboAt(before);
  return n ? <p className="arabic__combo">Combo ×{n}</p> : null;
}
