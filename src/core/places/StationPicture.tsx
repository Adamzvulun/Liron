import { PlacePicture } from './PlacePicture.tsx';
import type { PlaceId } from './pictures.ts';
import './station-picture.css';

/** The places whose `data-hall` isn't their own name. */
const HALL: Partial<Record<PlaceId, string>> = { 'inn-table': 'inn', notices: 'board' };

/**
 * A place's picture behind a screen (#1043, #1046): sharp, held to the screen while the page
 * scrolls, under one plain layer at a station. `plain` leaves the layer off (the Market, the
 * Notice Board, the Arena). `data-hall` names it for the styles of what stands on it.
 */
export function StationPicture({ place, plain = false }: { place: PlaceId; plain?: boolean }) {
  return (
    <div
      className={plain ? 'hall-backdrop' : 'hall-backdrop station-picture'}
      aria-hidden="true"
      data-hall={HALL[place] ?? place}
    >
      <PlacePicture place={place} />
    </div>
  );
}
