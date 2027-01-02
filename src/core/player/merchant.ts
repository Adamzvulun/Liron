// The words and rules of the merchant's board (#1950).
import { DYES, GEAR } from '../avatar/looks.ts';
import { MARKET_UNREACHED, Unreachable, type MerchantDay, type Ware } from '../progress/store.ts';
import { isFurniture } from './market.ts';

export type Thing = Pick<Ware, 'id' | 'kind' | 'slot'>;

/** What this build can draw and name; null for a thing that came after it. */
export function thingOf(id: string): Thing | null {
  if (isFurniture(id))
    return { id, kind: /^(wallpaper|floor)-/.test(id) ? 'style' : 'furniture', slot: null };
  if (DYES.some((d) => d.id === id)) return { id, kind: 'color', slot: null };
  const gear = GEAR.find((g) => g.id === id);
  return gear ? { id, kind: 'gear', slot: gear.slot } : null;
}

/** Why one of yours can’t go, or why it isn’t up for now. */
export const heldWords = (why: 'worn' | 'placed', id: string) =>
  why === 'worn'
    ? 'You’re wearing it.'
    : thingOf(id)?.kind === 'style'
      ? 'It’s up in your house.'
      : 'It stands in your house.';

const REFUSED: Record<string, string> = {
  'one-a-day': 'You’ve already swapped today.',
  'not-here': 'He doesn’t have that today.',
  'other-price': 'He only takes a thing of the same price.',
  earned: 'You earned that one, so it stays yours.',
  gone: 'You don’t have that anymore.',
  owned: 'You already have this.',
  gold: 'Not enough gold yet.',
};

/** What a swap that failed says; null for a failure nothing here knows. */
export function swapProblem(e: unknown, give: string): string | null {
  if (e instanceof Unreachable) return MARKET_UNREACHED;
  const why = /swap refused: ([\w-]+)/.exec((e as Error).message)?.[1] ?? '';
  return why === 'worn' || why === 'placed' ? heldWords(why, give) : (REFUSED[why] ?? null);
}

/** The board as it is after a swap, before it is read again. */
export const swappedDay = (d: MerchantDay, gave: string, got: string): MerchantDay => {
  const fee = d.things.find((t) => t.id === got)?.fee ?? 0;
  return {
    ...d,
    swapped: { gave, got, fee },
    things: d.things.map((t) => (t.id === got ? { ...t, owned: true } : t)),
    mine: d.mine.filter((m) => m.id !== gave),
  };
};
