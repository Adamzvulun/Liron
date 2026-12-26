// What the open message form holds back from the screen under it (#1555).
import { pauseLessons } from '../pause.ts';

/**
 * Lesson time and sound stop, and no key typed into the form reaches the lessons, which listen on
 * `window`. Returns the way to let go.
 */
export function holdLesson(page: EventTarget): () => void {
  const resume = pauseLessons();
  /** The keys that went down in the form. */
  const down = new Set<string>();
  const keyDown = (e: Event) => {
    e.stopPropagation();
    const { code, repeat } = e as KeyboardEvent;
    if (!repeat) down.add(code);
  };
  // A key held since before the form opened is still let go of under it (the sending key).
  const keyUp = (e: Event) => {
    if (down.delete((e as KeyboardEvent).code)) e.stopPropagation();
  };
  page.addEventListener('keydown', keyDown);
  page.addEventListener('keyup', keyUp);
  return () => {
    page.removeEventListener('keydown', keyDown);
    page.removeEventListener('keyup', keyUp);
    resume();
  };
}
