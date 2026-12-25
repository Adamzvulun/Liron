// The roof seen from the corner (#1027): its one picture (art/corner/roof.py), on the house's stage
// and grid. Over it go roomScene's pieces, on the house's wall places (walls.ts).
import listing from '../../../assets/corner/roof.json';
import picture from '../../../assets/corner/roof.avif';
import tall from '../../../assets/corner/roof-tall.avif';
import type { Box } from './view.ts';

/** What of the stage the picture covers: the sky, the city below, the house and its roof. */
export const ROOF_BOX = listing.box as unknown as Box;
export const ROOF_PICTURE = picture;
/** The taller one, which an upright phone loads instead (#1473): more sky above, more city below. */
export const ROOF_TALL = { href: tall, sky: '#38202f', box: listing.tall.box as unknown as Box };
/** The floor's squares alone: the pieces' shadows stay on them. */
export const ROOF_FLOOR_OUTLINE = listing.floor.map((p) => p.join(',')).join(' ');
