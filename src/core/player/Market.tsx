import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FurniturePicture } from '../home/FurniturePicture.tsx';
import type { Look } from '../avatar/looks.ts';
import type { MarketStall, Ware } from '../progress/store.ts';
import { Link } from '../Link.tsx';
import { Button } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { PlaceWait } from '../ui/PlaceWait.tsx';
import { CoinIcon, ShieldIcon } from './icons.tsx';
import { wareName, wareNote } from './market.ts';
import { TryOn } from './TryOn.tsx';
import type { RoomId } from '../home/layout.ts';
import { GiftOffer, type Giving } from '../fellowship/GiftOffer.tsx';
import { DyeCloth, WareThing } from './WareThing.tsx';
import './market.css';

/** The ware as a thing: the piece of gear, a dyed cloth, the shield, or the furniture in a room. */
function WareArt({ ware, look }: { ware: Ware; look: Look }) {
  if (ware.kind === 'furniture' || ware.kind === 'style')
    return <FurniturePicture id={ware.id} className="market__room" />;
  if (ware.kind === 'functional') {
    return (
      <span className="market__shield">
        <ShieldIcon />
      </span>
    );
  }
  if (ware.kind === 'color') return <DyeCloth id={ware.id} />;
  return <WareThing id={ware.id} look={look} />;
}

/** The words on a ware’s way to look before buying (#1280). */
const lookWords = (w: Ware) =>
  w.kind === 'furniture' || w.kind === 'style'
    ? 'See it at home'
    : w.slot === 'pet'
      ? 'See it with you'
      : 'Try it on';

/**
 * The Market's stall (#49): 5 wares a day, bought with gold. The database checks the stock, the
 * price and what you own; the stall only shows what it's told.
 */
export function Market({
  stall,
  look,
  gold,
  onLoad,
  onBuy,
  onRoom,
  giving,
}: {
  stall: MarketStall | null;
  look: Look;
  gold: number | null;
  /** Reads the stall; resolves false if it couldn't. */
  onLoad: () => Promise<boolean>;
  onBuy: (id: string) => Promise<string | null>;
  /** Your saved room, for “See it at home” (#1280). */
  onRoom: (where: RoomId) => Promise<unknown>;
  /** Gifts for friends (task 3.5); absent for a player with no friend. */
  giving?: Giving | null;
}) {
  const [buying, setBuying] = useState<string | null>(null);
  const [said, setSaid] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [trying, setTrying] = useState<Ware | null>(null);
  const wares = useRef<HTMLUListElement>(null);
  // When a press last moved the wares, or was ignored.
  const moved = useRef(-Infinity);
  // Once bought, the Buy button goes or turns off: the keyboard stays on its ware.
  useLayoutEffect(() => {
    if (!said?.ok) return;
    const price = wares.current?.querySelector<HTMLElement>(`[data-price="${said.id}"]`);
    const at = document.activeElement;
    if (at === document.body || (price?.contains(at) && at?.matches(':disabled')))
      price?.focus({ preventScroll: true });
  }, [said]);
  const load = useCallback(() => void onLoad().then((ok) => setFailed(!ok)), [onLoad]);
  const retry = () => {
    setFailed(false);
    load();
  };
  useEffect(() => {
    load();
  }, [load]);
  if (!stall) {
    return failed ? (
      <p className="place__loading" role="status">
        The stall couldn’t be set out.{' '}
        <Button kind="plain" onClick={retry}>
          Try again
        </Button>
      </p>
    ) : (
      <PlaceWait of="answer" className="place__loading">
        Setting out the wares…
      </PlaceWait>
    );
  }
  const buy = async (w: Ware, pointer: boolean) => {
    setBuying(w.id);
    const problem = await onBuy(w.id);
    // A second tap right after the answer isn't the next buy (#1305).
    if (pointer) moved.current = performance.now();
    setBuying(null);
    setSaid({ id: w.id, text: problem ?? `${wareName(w)} is yours.`, ok: problem === null });
  };
  return (
    <>
      <Panel
        title="Today’s wares"
        className="market"
        aside={
          gold !== null && (
            <span className="market__purse">
              <CoinIcon /> {gold.toLocaleString('en-US')} gold
            </span>
          )
        }
      >
        <p className="panel__note">Five wares a day. Gold only, earned by learning.</p>
        <ul
          className="market__wares"
          ref={wares}
          // A held Enter is one press: the shield's Buy stays on, and would buy the next one.
          onKeyDownCapture={(e) => e.key === 'Enter' && e.repeat && e.preventDefault()}
          // For a moment after a press moves the wares no tap or click lands: the second of a double
          // tap would press whatever came under the finger, even a Buy. Each one ignored starts the
          // moment again. Keys work at once.
          onClickCapture={(e) => {
            if (e.detail === 0 || e.timeStamp - moved.current >= 400) return;
            moved.current = e.timeStamp;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {stall.wares.map((w) => {
            // The purse shown is the newest; the stall's flag may be from before it moved.
            const affordable = gold !== null ? gold >= w.price : w.affordable;
            return (
              <li key={w.id} className="market__ware">
                <WareArt ware={w} look={look} />
                <div className="market__words">
                  <span className="market__name">{wareName(w)}</span>
                  <span className="panel__note">{wareNote(w)}</span>
                </div>
                <div className="market__price" data-price={w.id} tabIndex={-1}>
                  {w.owned ? (
                    <span className="market__owned">
                      {w.kind === 'functional' ? 'You hold 2' : 'Yours'}
                    </span>
                  ) : (
                    <Button
                      className="market__buy"
                      busy={buying === w.id}
                      disabled={!affordable || (buying !== null && buying !== w.id)}
                      aria-label={`Buy ${wareName(w)} for ${w.price} gold`}
                      onClick={(e) => void buy(w, e.detail > 0)}
                    >
                      <CoinIcon />
                      {buying === w.id ? 'Buying…' : w.price}
                    </Button>
                  )}
                  {!w.owned && !affordable && gold !== null && (
                    <span className="market__short">{w.price - gold} more gold</span>
                  )}
                </div>
                <div className="market__more">
                  <span className="market__said" role="status">
                    {said?.id === w.id ? said.text : ''}
                  </span>
                  {!w.owned && w.kind !== 'functional' && (
                    <Button
                      kind="quiet"
                      className="market__look"
                      busy={buying === w.id}
                      aria-label={`${lookWords(w)}: ${wareName(w)}`}
                      onClick={(e) => {
                        // Safari doesn’t focus a tapped button, and the focus comes back to it.
                        e.currentTarget.focus({ preventScroll: true });
                        setTrying(w);
                      }}
                    >
                      {lookWords(w)}
                    </Button>
                  )}
                  {said?.id === w.id &&
                    said.ok &&
                    (w.kind === 'furniture' || w.kind === 'style') && (
                      <Link className="market__try" href="/house">
                        Place it in your room
                      </Link>
                    )}
                  {said?.id === w.id && said.ok && (w.kind === 'gear' || w.kind === 'color') && (
                    <Link className="market__try" href="/house#wardrobe">
                      Try it on at your house
                    </Link>
                  )}
                  {giving && giving.friends.length > 0 && w.kind !== 'functional' && (
                    <GiftOffer
                      item={w.id}
                      name={wareName(w)}
                      price={w.price}
                      affordable={affordable}
                      giving={giving}
                      onMoved={(at) => (moved.current = at)}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="panel__note market__dawn">New wares at dawn tomorrow.</p>
      </Panel>
      {/* Beside the board, not in it: it is a container, which can hold a fixed child inside. */}
      {trying && (
        <TryOn ware={trying} look={look} onRoom={onRoom} onClose={() => setTrying(null)} />
      )}
    </>
  );
}
