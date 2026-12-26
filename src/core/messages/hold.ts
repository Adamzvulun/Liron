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

/**
 * A phone lays its keyboard over a fixed window: `--above` and `--below` say what is hidden, so
 * the form stands in what is left. A pinch-zoom shrinks the same numbers, so none then.
 */
export function fitKeyboard(
  el: { style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'> },
  view: Pick<VisualViewport, 'height' | 'offsetTop' | 'scale'>,
  height: number,
) {
  if (view.scale > 1.01) {
    el.style.removeProperty('--above');
    el.style.removeProperty('--below');
    return;
  }
  el.style.setProperty('--above', `${Math.max(0, view.offsetTop)}px`);
  el.style.setProperty('--below', `${Math.max(0, height - view.height - view.offsetTop)}px`);
}
