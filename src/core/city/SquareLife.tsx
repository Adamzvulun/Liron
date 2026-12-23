// Small life on the square (#1042): the lit windows breathe and smoke rises, by CSS alone and
// only with a mouse, and
// while its switch in Settings is on. A touch screen holds still and fetches nothing: layers crashed an iPhone.
import { useState, useSyncExternalStore } from 'react';
import { fileUrl } from '../places/pictures.ts';
import { SQUARE } from './layout.ts';
import { useLively, useMovement } from './movement.ts';
import './square-life.css';

/** A picture's load says nothing to its parents, so it is heard on the way down. */
function onPicture(changed: () => void) {
  document.addEventListener('load', changed, true);
  return () => document.removeEventListener('load', changed, true);
}
function arrived() {
  const img = document.querySelector<HTMLImageElement>('.city__stage .place-picture img');
  return !!img?.complete && img.naturalWidth > 0;
}

function onTab(changed: () => void) {
  document.addEventListener('visibilitychange', changed);
  return () => document.removeEventListener('visibilitychange', changed);
}

function Glow({
  lit,
}: {
  lit: { file: string; x: number; y: number; width: number; height: number };
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      className="square-life__glow"
      src={fileUrl(lit.file)}
      alt=""
      width={lit.width}
      height={lit.height}
      style={{ left: lit.x, top: lit.y }}
      onError={() => setFailed(true)}
    />
  );
}

const CLOUD =
  'M8 24C1 24 0 15 7 13C5 5 15 1 19 7C24 2 33 7 29 14C35 17 31 26 23 23C19 28 11 28 8 24Z';

/** Its own component, so a change of screen or tab draws this again and never the square. */
export function SquareLife() {
  const lively = useLively();
  const on = useMovement();
  // Nothing is asked for before the square's own picture is there. Once it has been, the life
  // stays: a browser swapping in the larger file must not blink it off.
  const there = useSyncExternalStore(onPicture, arrived, () => false);
  const [ready, setReady] = useState(false);
  if (there && !ready) setReady(true);
  const hidden = useSyncExternalStore(
    onTab,
    () => document.visibilityState === 'hidden',
    () => false,
  );
  if (!lively || !on || !ready) return null;
  return (
    <div className={`square-life${hidden ? ' square-life--paused' : ''}`} aria-hidden="true">
      {Object.values(SQUARE.places).map(
        (place) => 'lit' in place && <Glow key={place.lit.file} lit={place.lit} />,
      )}
      {SQUARE.smoke.map(([x = 0, y = 0]) =>
        [0, 1, 2].map((n) => (
          <div
            key={`${x},${y},${n}`}
            className="square-life__puff"
            data-smoke
            style={{ left: x - 17, top: y - 22 }}
          >
            <svg viewBox="0 0 34 28" width="34" height="28">
              <path d={CLOUD} />
            </svg>
          </div>
        )),
      )}
    </div>
  );
}
