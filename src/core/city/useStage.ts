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
  const [view, setView] = useState({ scale: 1, x: 0, y: 0, pan: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resize = () => {
      const pan = panning(frame ?? el);
      const next = pan
        ? { scale: el.clientHeight / STAGE.height, x: 0, y: 0, pan }
        : { ...fit(el.clientWidth, el.clientHeight), pan };
      // The same view again draws nothing new: a fresh object would redraw the whole stage on every resize note.
      setView((v) =>
        v.scale === next.scale && v.x === next.x && v.y === next.y && v.pan === next.pan ? v : next,
      );
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fit, frame]);
  // Keep the same spot in the middle when the scale changes (the HUD loading above shrinks the
  // view); start at `startX`.
  const center = useRef(startX);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !view.pan) return;
    el.scrollLeft = center.current * view.scale - el.clientWidth / 2;
    const remember = () => {
      center.current = (el.scrollLeft + el.clientWidth / 2) / view.scale;
    };
    el.addEventListener('scroll', remember, { passive: true });
    return () => el.removeEventListener('scroll', remember);
  }, [view.pan, view.scale]);
  return [ref, view] as const;
}
