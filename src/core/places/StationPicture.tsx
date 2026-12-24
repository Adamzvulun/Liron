import { PlacePicture } from './PlacePicture.tsx';
import type { PlaceId } from './pictures.ts';
import './station-picture.css';

/**
 * A place's picture behind a station's screen (#1043): sharp, held to the screen while the page
 * scrolls, under one plain layer. `data-hall` names it for the styles of what stands on it.
 */
export function StationPicture({ place }: { place: PlaceId }) {
  return (
    <div
      className="hall-backdrop station-picture"
      aria-hidden="true"
      data-hall={place === 'inn-table' ? 'inn' : place}
    >
      <PlacePicture place={place} />
    </div>
  );
}
