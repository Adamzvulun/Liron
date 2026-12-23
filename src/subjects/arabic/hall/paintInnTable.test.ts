import { describe, expect, it } from 'vitest';
import { INN_TABLE_STAGE, paintInnTable } from './paintInnTable.ts';

describe('the innkeeper’s table up close (roadmap A6)', () => {
  it('paints a whole scene for its stage, with no unfinished numbers, the same every time', () => {
    const svg = paintInnTable();
    expect(paintInnTable()).toBe(svg);
    expect(INN_TABLE_STAGE).toEqual({ width: 1920, height: 1080 });
    expect(svg).toContain('<defs>');
    expect(svg).toContain('it-brass');
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });
});
