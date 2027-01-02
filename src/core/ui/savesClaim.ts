// Results that have a “Not saved yet” box of their own, after their buttons (NextStep.tsx): there a
// screen’s own `NotSaved` says nothing, so there is never a second one.
let results = 0;
const watching = new Set<() => void>();
const count = (by: number) => {
  results += by;
  watching.forEach((tell) => tell());
};
export function claimSaves() {
  count(1);
  return () => count(-1);
}
export const claimed = () => results > 0;
export function subscribeClaims(tell: () => void) {
  watching.add(tell);
  return () => void watching.delete(tell);
}
