import { useState } from 'react';
import places from '../../assets/places/places.json';
import { cutoutSources, pictureSources, type PlaceId } from './pictures.ts';
import '../city/finale.css';

/** The finale's card is narrow only on a phone held upright; a tablet's gets the wide picture. */
const PHONE = '(orientation: portrait) and (max-width: 640px)';

/**
 * The picture on a finale's card (#1043, #1044), shown whole. With `light`, that cut-out comes on
 * over it once both files are here, and stays; without its file the picture stays dark.
 */
export function FinalePicture({
  place,
  alt,
  light,
}: {
  place: PlaceId;
  alt: string;
  light?: string;
}) {
  const [here, setHere] = useState({ picture: false, light: false });
  const { src, tall } = pictureSources(place);
  // The files' own sizes, so the card holds the picture's room before it arrives.
  const sizes = places[place].pictures;
  const wide = sizes.find((p) => p.width > p.height);
  const narrow = sizes.find((p) => p.width <= p.height);
  const cut = light ? cutoutSources(place, light) : undefined;
  return (
    <div className="finale__scene">
      <picture>
        {tall && <source media={PHONE} srcSet={tall} {...size(narrow)} />}
        <img
          src={src}
          alt={alt}
          {...size(wide)}
          onLoad={() => setHere((was) => ({ ...was, picture: true }))}
        />
      </picture>
      {cut && (
        <picture>
          <source media={PHONE} srcSet={cut.tall.src} />
          <img
            className={
              here.picture && here.light ? 'finale__light finale__light--on' : 'finale__light'
            }
            src={cut.wide.src}
            alt=""
            onLoad={() => setHere((was) => ({ ...was, light: true }))}
          />
        </picture>
      )}
    </div>
  );
}

const size = (p?: { width: number; height: number }) => p && { width: p.width, height: p.height };
