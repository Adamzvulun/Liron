// The Market shows and judges a haggled price (#1962).
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK } from '../avatar/looks.ts';
import type { MarketStall } from '../progress/store.ts';
import { Market } from './Market.tsx';

vi.mock('../ui/backStep.ts', () => ({ useBackTidy: () => {}, useBackStep: () => {} }));

const stall: MarketStall = {
  day: '2027-01-02',
  wares: [
    {
      id: 'streak-shield',
      kind: 'functional',
      slot: null,
      rarity: 'common',
      price: 180,
      now: 144,
      owned: false,
      affordable: true,
    },
  ],
};
const shown = (gold: number) =>
  renderToStaticMarkup(
    <Market
      stall={stall}
      look={DEFAULT_LOOK}
      gold={gold}
      onLoad={async () => true}
      onBuy={async () => null}
      onRoom={async () => null}
    />,
  );

describe('a haggled price on the stall (#1962)', () => {
  it('is the one shown, and the one the purse is judged against', () => {
    expect(shown(150)).toContain('for 144 gold');
    expect(shown(150)).not.toContain('disabled');
    expect(shown(100)).toContain('44 more gold');
  });
});
