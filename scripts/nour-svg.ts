// Nour on the landing page (welcome/nour.svg): the guide (ADR 0053) as the city paints them. The
// page is plain HTML with no React, so the figure is written out once by the app's own painter.
//
//   node scripts/nour-svg.ts
//
// Run it again when Nour's look or the painter changes; tests/nour-svg.test.ts says when.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { paintFigure, type FigureShapes } from '../src/core/avatar/figure.ts';
import { AVATAR_BOX } from '../src/core/avatar/paint.ts';
import head from '../src/core/avatar/parts/head.json' with { type: 'json' };
import pole from '../src/core/avatar/parts/pole.json' with { type: 'json' };
import slim from '../src/core/avatar/parts/slim.json' with { type: 'json' };
import robe from '../src/core/avatar/pieces/robe.json' with { type: 'json' };
import { NOUR_LOOK } from '../src/core/guide/nour.ts';

export const nourSvg = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${AVATAR_BOX.width} ${AVATAR_BOX.height + 10}">${paintFigure(
    NOUR_LOOK,
    // Nour is slim, in the robe: change these with NOUR_LOOK.
    { body: slim, head, pole, pieces: { robe } } as unknown as FigureShapes,
    { pole: true, pet: false },
  )}</svg>\n`;

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(new URL('../welcome/nour.svg', import.meta.url), nourSvg());
}
