// Throwaway mockup: the app's own painters, handed to index.html. Not part of the app.
import { paintInnTable } from '../../../../src/subjects/arabic/hall/paintInnTable.ts';
import { paintedTower, lampSpots } from '../../../../src/subjects/morse/hall/paintTower.ts';
import { paintedKhan, paintMilestones } from '../../../../src/subjects/arabic/hall/paintKhan.ts';
import { paintCity } from '../../../../src/core/city/painter.js';
import { paintAvatar } from '../../../../src/core/avatar/paint.ts';
import { DEFAULT_LOOK } from '../../../../src/core/avatar/looks.ts';
import { NOUR_LOOK } from '../../../../src/core/guide/nour.ts';
Object.assign(window, {
  paintInnTable, paintedTower, lampSpots, paintedKhan, paintMilestones, paintCity, paintAvatar, DEFAULT_LOOK, NOUR_LOOK,
});
