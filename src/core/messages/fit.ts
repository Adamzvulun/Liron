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
