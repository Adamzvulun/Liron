import { useLayoutEffect, useRef, useState } from 'react';
import {
  STAGE,
  stepBack,
  TOP_BAR,
  TALL_BOX,
  UPRIGHT_SHOWN,
  WIDE_BOX,
  wideFit,
  wordScale,
} from './layout.ts';

/** On a phone held upright the camera stands back and the view pans sideways (#27, #1472). */
const panning = (el: Element) => el.clientWidth < 900 && el.clientHeight > el.clientWidth;

/**
 * Scale and position for the painted stage (the city) inside the element the returned ref is put
 * on. The camera stands back from the stage and a picture that reaches past it fills the view
 * (`box`: what that picture covers). Upright phones see `UPRIGHT_SHOWN` across and scroll sideways,
 * starting with `startX` (a stage x) in the middle; a wider upright window sees the whole width of
 * the tall picture; every other window gets the wide one (`wideFit`). When panning, `x` is where the
 * stage's origin lies in the scrolled content.
 *
 * `frame` is the element whose shape picks the layout, the view itself by default. A view whose
 * size depends on the layout needs another, or each choice undoes itself (#1132).
 */
export function useStage(startX: number, frame?: Element, marked = false) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({
    scale: 1,
    x: 0,
    y: 0,
    pan: false,
    size: '',
    box: WIDE_BOX,
    words: 1,
    more: 0,
    bar: TOP_BAR,
  });
  const measure = useRef(() => {});
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The top boards, over the view: larger text makes them taller than TOP_BAR.
    const hud = el.parentElement?.querySelector('.lobby__top .hud');
    const resize = () => {
      const pan = panning(frame ?? el);
      const [w, h] = [el.clientWidth, el.clientHeight];
      // As the pictures' `media` asks it (places/pictures.ts).
      const upright = (frame ?? el).clientHeight > (frame ?? el).clientWidth;
      const box = upright ? TALL_BOX : WIDE_BOX;
      // The root is 18 px at the app's own text size (#1472).
      const large = pan && parseFloat(getComputedStyle(document.documentElement).fontSize) > 18;
      const under = hud ? hud.getBoundingClientRect().bottom - el.getBoundingClientRect().top : 0;
      const bar = Math.max(TOP_BAR, Math.ceil(under));
      const fit = upright
        ? stepBack(w, h, pan ? UPRIGHT_SHOWN : STAGE.width, TALL_BOX, undefined, large, bar, marked)
        : { ...wideFit(w, h), bar: TOP_BAR };
      const words = pan ? fit.scale : wordScale(w, h);
      const next = pan
        ? // A new size re-places the view, and listens for scrolls at that size.
          { ...fit, x: -(TALL_BOX[0] ?? 0) * fit.scale, pan, size: `${w}x${h}`, box, words }
        : { ...fit, pan, size: '', box, words };
      // The same view again draws nothing new: a fresh object would redraw the whole stage on every resize note.
      setView((v) =>
        v.scale === next.scale &&
        v.x === next.x &&
        v.y === next.y &&
        v.pan === next.pan &&
        v.box === next.box &&
        v.words === next.words &&
        v.size === next.size &&
        v.more === next.more &&
        v.bar === next.bar
          ? v
          : next,
      );
    };
    measure.current = resize;
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    if (hud) observer.observe(hud);
    return () => observer.disconnect();
  }, [frame, marked]);
  // An upright phone's layout brings the dock, which takes from the view: measured again before that
  // is painted, or the first frame has the stage too low (the observer's note comes later, #1780).
  useLayoutEffect(() => measure.current(), [view.pan]);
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
