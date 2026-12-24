import { describe, expect, it } from 'vitest';
import { paintTower, TOWER_STAGE } from './paintTower.ts';

describe('the painted Signal Tower (#33)', () => {
  it('paints every station inside the stage, the same every time', () => {
    const painted = paintTower();
    expect(paintTower()).toEqual(painted);
    const { stations } = painted;
    for (const { svg, box } of Object.values(stations)) {
      expect(svg).toContain('<path');
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.w).toBeLessThanOrEqual(TOWER_STAGE.width);
      expect(box.y + box.h).toBeLessThanOrEqual(TOWER_STAGE.height);
    }
  });

  it('shows the sending key uncovered, and padlocks the Radio Room only while locked', () => {
    const { sending, radio } = paintTower().stations;
    expect(radio.locked).toContain('<rect');
    expect(radio.svg).not.toContain(radio.locked);
    expect(sending.svg).toContain('<ellipse'); // the key's knob, uncovered
    expect(sending.svg).not.toContain('#EADCC0'); // no dust sheet on an open table
  });
});
