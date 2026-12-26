// Where the player is, sent along with a message (#1515, #1555). In memory only, and only the
// game's own names: a screen's title can hold a friend's name.
import type { RoadAnswer } from '../road/road.ts';

let last = 'the square';
/** The chapter and lesson or quest, while its screen is open. */
let finer = '';
export const stoodIn = (place: string) => {
  last = place;
};
/** While the square is up it is the place; gone to Settings, the last place visited still is. */
let square = false;
export function onTheSquare(): () => void {
  square = true;
  return () => {
    square = false;
  };
}
/** Returns the way to leave it, which takes nothing from a screen that came after. */
export function stoodAt(words: string): () => void {
  finer = words;
  return () => {
    if (finer === words) finer = '';
  };
}
/** Cut as the database cuts it, so the form says what is sent. */
export const lastPlace = () =>
  square ? 'the square' : (finer ? `${last}, ${finer}` : last).slice(0, 60);

/**
 * “chapter 1, The First Two Sounds”: the road’s step when this door is where it is done, else the
 * door’s own name in the player’s chapter.
 */
export function questWords({ now, position }: RoadAnswer, door: string, name: string): string {
  const step = now.kind === 'step' && now.step.door === door ? now.step : undefined;
  const chapter = (step ?? position?.step)?.chapter;
  return [chapter && `chapter ${chapter}`, step?.title ?? name].filter(Boolean).join(', ');
}
