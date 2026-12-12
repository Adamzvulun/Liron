// The combo bonus inside a letter or word session (#787, docs/game/economy.md): every 5 right
// answers in a row is one combo, worth a little XP, capped for the session.
export const COMBO_RUN = 5;
export const COMBO_XP = 2;
export const COMBO_CAP = 3;

/** Combos reached: a run of 5 counts once, a run of 10 twice, a miss starts the run over. */
export function combosOf(results: readonly boolean[]): number {
  let run = 0;
  let combos = 0;
  for (const right of results) {
    run = right ? run + 1 : 0;
    if (run > 0 && run % COMBO_RUN === 0) combos++;
  }
  return combos;
}

/** The combo a right answer would complete after `before`, or 0: none, or past the cap (it pays nothing). */
export function comboAt(before: readonly boolean[]): number {
  const n = combosOf([...before, true]);
  return n > combosOf(before) && n <= COMBO_CAP ? n : 0;
}

/** The XP a session's answers earn from combos, at most COMBO_CAP of them. */
export const comboBonus = (results: readonly boolean[]) =>
  Math.min(combosOf(results), COMBO_CAP) * COMBO_XP;
