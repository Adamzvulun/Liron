import { useLayoutEffect, useRef, useState } from 'react';
import { STAGE, stageFit } from './layout.ts';

/** On a phone held upright the scene fills the height and pans sideways (#27). */
const panning = (el: Element) => el.clientWidth < 900 && el.clientHeight > el.clientWidth;

/**
 * Scale and position for a painted 1920×1080 stage (the city, the Signal Tower) inside the
 * element the returned ref is put on. Wide windows are filled (`stageFit`); upright phones fill
 * the height and scroll sideways, starting with `startX` (a stage x) in the middle. `fit` can
 * replace the city's rule for wide windows.
 *
 * `frame` is the element whose shape picks the layout, the view itself by default. A view whose
 * size depends on the layout needs another, or each choice undoes itself (#1132).
 */
export function useStage(startX: number, fit: typeof stageFit = stageFit, frame?: Element) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0, pan: false, size: '' });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resize = () => {
      const pan = panning(frame ?? el);
      const next = pan
        ? // The height, unless a very short window would leave a band beside the picture.
          {
            scale: Math.max(el.clientHeight / STAGE.height, el.clientWidth / STAGE.width),
            x: 0,
            y: 0,
            pan,
            // A new size re-places the view, and listens for scrolls at that size.
            size: `${el.clientWidth}x${el.clientHeight}`,
          }
        : { ...fit(el.clientWidth, el.clientHeight), pan, size: '' };
      // The same view again draws nothing new: a fresh object would redraw the whole stage on every resize note.
      setView((v) =>
        v.scale === next.scale &&
        v.x === next.x &&
        v.y === next.y &&
        v.pan === next.pan &&
        v.size === next.size
          ? v
          : next,
      );
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fit, frame]);
  // Keep the same spot in the middle when the scale changes (the bar loading below shrinks the
  // view); start at `startX`.
  const center = useRef(startX);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !view.pan) return;
    el.scrollLeft = center.current * view.scale - el.clientWidth / 2;
    const [width, height] = [el.clientWidth, el.clientHeight];
    const remember = () => {
      // A turned phone scrolls before this view is measured again: not the player's choice.
      if (el.clientWidth !== width || el.clientHeight !== height) return;
      center.current = (el.scrollLeft + el.clientWidth / 2) / view.scale;
    };
    el.addEventListener('scroll', remember, { passive: true });
    return () => el.removeEventListener('scroll', remember);
  }, [view.pan, view.scale, view.size]);
  return [ref, view, center] as const;
}
