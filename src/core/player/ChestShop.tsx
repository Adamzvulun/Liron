import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMessageOpen } from '../messages/open.ts';
import { CHESTS_A_DAY, MAX_SHIELDS } from '../progress/economy.ts';
import type { BoughtChest, ChestShop as Shop } from '../progress/store.ts';
import { useBackStep } from '../ui/backStep.ts';
import { Button } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { ChestArt, ChestOpening } from './Chests.tsx';
import { chestName, chestOdds, type ChestOdds } from './chests.ts';
import { CoinIcon, GemIcon } from './icons.tsx';
import { CHEST_UNANSWERED } from './player.ts';
import type { useTapGuard } from './tapGuard.ts';

const percent = (p: number) => `${Math.round(p * 100)}%`;

function odds({ gold, gemChance, gems, gearChance, shieldChance }: ChestOdds) {
  return [
    `${gold[0]}–${gold[1]} gold`,
    gemChance < 1 ? `Gem: ${percent(gemChance)}` : `Always ${gems[0]}–${gems[1]} gems`,
    `Thing to wear or for your room: ${percent(gearChance)}`,
    `Streak shield: ${percent(shieldChance)}`,
  ];
}

/** The bought chest’s scene. Back closes it and stays at the Market (#1407). */
function BoughtScene({ contents, onDone }: { contents: BoughtChest; onDone: () => void }) {
  useBackStep(() => {
    onDone();
    return false;
  });
  return <ChestOpening contents={contents} onDone={onDone} settle />;
}

/** The Market’s second board (#1898): chests to buy, each opened as it is bought. */
export function ChestShop({
  shop,
  day,
  gold,
  gems,
  guard,
  tries,
  buying,
  bought,
  covered,
  onBuy,
  onCollect,
}: {
  shop: Shop;
  day: string;
  gold: number | null;
  gems: number | null;
  /** The wares’ own, so a press on either board guards both. */
  guard: ReturnType<typeof useTapGuard>;
  /** The kinds with a try that has no answer yet: pressing only asks for it. */
  tries: Readonly<Record<string, string>>;
  /** The kind whose press is still waited for. */
  buying: string | null;
  bought: BoughtChest | undefined;
  /** A celebration is up, drawn over the Market. */
  covered: boolean;
  onBuy: (kind: string) => Promise<BoughtChest | string | null>;
  onCollect: () => void;
}) {
  // Under another window the scene would be unseen, yet Back would close it: it waits.
  const formOpen = useMessageOpen();
  const [said, setSaid] = useState<{ kind: string; text: string; day: string } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // The kind just collected, whose button gets the focus back.
  const collected = useRef<string>(undefined);
  const spot = (kind: string) => list.current?.querySelector<HTMLElement>(`[data-chest="${kind}"]`);
  // An effect: the dialog gives its own focus back first.
  useEffect(() => {
    const kind = collected.current;
    if (!kind || bought) return;
    collected.current = undefined;
    (spot(kind)?.querySelector<HTMLElement>('button:enabled') ?? heading.current)?.focus();
  }, [bought]);
  // A refusal turned the pressed button off: the keyboard stays on its chest.
  useEffect(() => {
    if (!said) return;
    const at = document.activeElement;
    const to = spot(said.kind);
    if (at === document.body || (to?.contains(at) && at?.matches(':disabled'))) to?.focus();
  }, [said]);
  // The wait ends, by an answer or by time: a second tap right then isn’t the next buy (#1305).
  const waited = useRef(buying);
  useLayoutEffect(() => {
    if (waited.current && !buying) guard.move();
    waited.current = buying;
  }, [buying, guard]);
  const buy = async (kind: string) => {
    setSaid(null);
    const got = await onBuy(kind);
    // No answer is said for as long as its try is kept.
    if (typeof got === 'string' && got !== CHEST_UNANSWERED) setSaid({ kind, text: got, day });
  };
  const collect = () => {
    collected.current = bought?.kind;
    onCollect();
  };
  return (
    <>
      <Panel title="Chests" titleRef={heading} className="chestshop">
        <p className="panel__note">
          A chest opens as you buy it.{' '}
          {shop.left > 0
            ? `${shop.left} of ${CHESTS_A_DAY} left today.`
            : `None left today. You get ${CHESTS_A_DAY} more tomorrow.`}
        </p>
        <ul className="chestshop__list" ref={list} {...guard.list}>
          {shop.kinds.map(({ kind, gold: goldPrice, gems: gemPrice }) => {
            const inside = chestOdds(kind);
            if (!inside) return null;
            const name = chestName(kind);
            const [price, have, unit] = gemPrice
              ? [gemPrice, gems, gemPrice === 1 ? 'gem' : 'gems']
              : [goldPrice, gold, 'gold'];
            const pending = kind in tries;
            const short = have === null ? 0 : Math.max(0, price - have);
            const off = !pending && (shop.left <= 0 || have === null || short > 0);
            const Icon = gemPrice ? GemIcon : CoinIcon;
            const words =
              said?.kind === kind && said.day === day
                ? said.text
                : pending && buying !== kind
                  ? CHEST_UNANSWERED
                  : '';
            return (
              <li key={kind} className="chestshop__chest">
                <ChestArt kind={kind} />
                <div className="chestshop__words">
                  <span className="market__name">{name}</span>
                  <ul className="chestshop__odds panel__note">
                    {odds(inside).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
                <div className="chestshop__price" data-chest={kind} tabIndex={-1}>
                  <Button
                    className="market__buy"
                    busy={buying === kind}
                    disabled={off || (buying !== null && buying !== kind)}
                    aria-label={`Buy ${name} for ${price} ${unit}`}
                    onClick={() => void buy(kind)}
                  >
                    <Icon />
                    {buying === kind ? 'Buying…' : price}
                  </Button>
                  {!pending && shop.left > 0 && short > 0 && (
                    <span className="market__short">
                      {short} more {gemPrice && short === 1 ? 'gem' : gemPrice ? 'gems' : 'gold'}
                    </span>
                  )}
                </div>
                <span className="market__said chestshop__said" role="status">
                  {words}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="panel__note chestshop__fine">
          A thing you already own, or a shield when you hold {MAX_SHIELDS}, comes as its price in
          gold. On average, a chest bought with gold gives back less gold than it costs.
        </p>
      </Panel>
      {bought && !covered && !formOpen && (
        <BoughtScene key={bought.id} contents={bought} onDone={collect} />
      )}
    </>
  );
}
