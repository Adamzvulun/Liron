import { SHORT } from '../city/layout.ts';
import { pictureSources, type PlaceId } from './pictures.ts';
import './place-picture.css';

/**
 * A place's picture behind a screen (ADR 0071): it fills its parent, which needs
 * `position: relative; isolation: isolate` so the words stay on top. The ground's color shows until
 * the picture arrives, and for good if it never does.
 */
export function PlacePicture({ place }: { place: PlaceId }) {
  const { ground, src, srcSet, sizes, tall, tallSizes, media, short } = pictureSources(place);
  return (
    // Keyed: another place starts from its own ground and fades in again.
    <picture key={place} className="place-picture" style={{ backgroundColor: ground }}>
      {tall && <source media={media} srcSet={tall} sizes={tallSizes} />}
      {short && <source media={SHORT} srcSet={short} />}
      <img
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        alt=""
        // The square is the first screen: its picture goes ahead of the rest.
        fetchPriority={place === 'square' ? 'high' : 'auto'}
        // Already here (back from a hall): shown at once, with no fade from the bare ground.
        ref={(img) => {
          if (img?.complete && img.naturalWidth) img.classList.add('place-picture--in');
        }}
        onLoad={(e) => e.currentTarget.classList.add('place-picture--in')}
      />
    </picture>
  );
}
