import { useLayoutEffect, useRef, useState } from 'react';
import { stageFit, stepBack, TALL_BOX, UPRIGHT_SHOWN, WIDE_SHOWN } from './layout.ts';

/** On a phone held upright the camera stands back and the view pans sideways (#27, #1472). The
 * same shapes as `UPRIGHT` in places/pictures.ts, which picks the tall picture. */
const panning = (el: Element) => el.clientWidth < 900 && el.clientHeight > el.clientWidth;

/**
 * Scale and position for the painted stage (the city) inside the element the returned ref is put
 * on. Wide windows are filled (`stageFit`); upright phones see `UPRIGHT_SHOWN` of it across and
 * scroll sideways over the tall picture (`stepBack`), starting with `startX` (a stage x) in the
 * middle. When panning, `x` is where the stage's origin lies in the scrolled content.
 *
 * `frame` is the element whose shape picks the layout, the view itself by default. A view whose
 * size depends on the layout needs another, or each choice undoes itself (#1132).
 */
export function useStage(startX: number, frame?: Element) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0, pan: false, size: '', more: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resize = () => {
      const pan = panning(frame ?? el);
      const [w, h] = [el.clientWidth, el.clientHeight];
      const shown = pan ? UPRIGHT_SHOWN : WIDE_SHOWN;
      // The root is 18 px at the app's own text size (#1472).
      const large = pan && parseFloat(getComputedStyle(document.documentElement).fontSize) > 18;
      const fit = shown ? stepBack(w, h, shown, TALL_BOX, large) : { ...stageFit(w, h), more: 0 };
      const next = pan
        ? // A new size re-places the view, and listens for scrolls at that size.
          { ...fit, x: -(TALL_BOX[0] ?? 0) * fit.scale, pan, size: `${w}x${h}` }
        : { ...fit, pan, size: '' };
      // The same view again draws nothing new: a fresh object would redraw the whole stage on every resize note.
      setView((v) =>
        v.scale === next.scale &&
        v.x === next.x &&
        v.y === next.y &&
        v.pan === next.pan &&
        v.size === next.size &&
        v.more === next.more
          ? v
          : next,
      );
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [frame]);
  // Keep the same spot in the middle when the scale changes (the bar loading below shrinks the
  // view); start at `startX`.
  const center = useRef(startX);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !view.pan) return;
    el.scrollLeft = center.current * view.scale + view.x - el.clientWidth / 2;
    const [width, height] = [el.clientWidth, el.clientHeight];
    const remember = () => {
      // A turned phone scrolls before this view is measured again: not the player's choice.
      if (el.clientWidth !== width || el.clientHeight !== height) return;
      center.current = (el.scrollLeft + el.clientWidth / 2 - view.x) / view.scale;
    };
    el.addEventListener('scroll', remember, { passive: true });
    return () => el.removeEventListener('scroll', remember);
  }, [view.pan, view.scale, view.x, view.size]);
  return [ref, view, center] as const;
}
