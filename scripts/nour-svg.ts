// Nour on the landing page (welcome/nour.svg): the guide (ADR 0053) as the city paints them. The
// page is plain HTML with no React, so the figure is written out once by the app's own avatar painter.
//
//   node scripts/nour-svg.ts
//
// Run it again when Nour's look or the painter changes; tests/nour-svg.test.ts says when.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AVATAR_BOX, paintAvatar } from '../src/core/avatar/paint.ts';
import { NOUR_LOOK } from '../src/core/guide/nour.ts';

export const nourSvg = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${AVATAR_BOX.width} ${AVATAR_BOX.height + 10}">${paintAvatar(
    NOUR_LOOK,
    { idPrefix: 'nour', pole: true, pet: false },
  )}</svg>\n`;

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(new URL('../welcome/nour.svg', import.meta.url), nourSvg());
}
