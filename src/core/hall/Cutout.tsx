import type { CSSProperties } from 'react';
import { PORTRAIT, cutoutSources, type PlaceId } from '../places/pictures.ts';
import { spotStyle } from './layout.ts';

/** One of a picture's cut-outs, laid on a named point at the picture's own scale (hall-frame.css). */
export function Cutout({ place, name, at }: { place: PlaceId; name: string; at: string }) {
  const { wide, tall } = cutoutSources(place, name);
  return (
    <picture className="hall-cut">
      <source media={PORTRAIT} srcSet={tall.src} />
      <img
        className="hall-spot"
        src={wide.src}
        alt=""
        style={
          {
            ...spotStyle(place, at),
            '--cut': wide.share,
            '--tcut': tall.share,
          } as CSSProperties
        }
      />
    </picture>
  );
}
