// Your own house in the corner view: the room and the roof over it (#1027), and the friends who
// come by (#1026, the-home.md §17).
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { setLookLost, useLookLost } from '../../avatar/lostLook.ts';
import { guardTap } from '../../player/useDialogFocus.ts';
import { Button } from '../../ui/Button.tsx';
import { Panel } from '../../ui/Panel.tsx';
import { PlaceWait } from '../../ui/PlaceWait.tsx';
import { parseLayout, STARTER, type RoomId } from '../layout.ts';
import { companyLine, useCompany, type Company, type LiveApi } from '../live.ts';
import { RoofOffer } from '../RoofOffer.tsx';
import { READING_ROOF, REREADING_ROOF, UNREAD_PURSE, UNREAD_ROOF, useRoof } from '../useRoof.ts';
import { CornerRoom } from './CornerRoom.tsx';
import { maybeUpThere } from './decorate.ts';
import { usePending } from './lostSave.ts';
import { useExtras } from './useExtras.ts';
import { useNews } from './useNews.ts';
import '../room.css';

/** How long the roof may take before the room says it is still reading it. */
const SLOW_MS = 1000;

const dropHash = () =>
  window.history.replaceState(
    window.history.state,
    '',
    window.location.pathname + window.location.search,
  );

export function CornerHouse({
  live,
  company,
  gems = null,
  onOpenRoof,
  onLoad,
  ...room
}: ComponentProps<typeof CornerRoom> & {
  live?: LiveApi;
  company?: Company;
  /** The player's gems, for the roof's price. */
  gems?: number | null;
  /** Opens the roof for its gems: null, or why not. Without it the roof isn't offered. */
  onOpenRoof?: () => Promise<string | null>;
}) {
  const [guests, move] = useCompany(live, company);
  const roofs = useRoof(onLoad, onOpenRoof, gems);
  const lookLost = useLookLost();
  // A save on its way is what both rooms go by, until it lands or fails (#1441).
  const coming = { home: usePending('home'), roof: usePending('roof') };
  // Read once: a climb starts the room afresh.
  const extras = useExtras(room.onHeld, room.onNotes, room.onTrophies, room.traded, room.onOffers);
  const { where, roof, asking, setAsking, climb } = roofs;
  const open = typeof roof === 'object' ? roof : null;
  const news = useNews(
    guests.map((g) => ({
      id: g.id,
      name: g.name,
      room: g.room,
      words: companyLine([g], where).replace(/\.$/, ' now.'),
    })),
  );

  // Each room as first read, or as Decorate left it: a climb shows it again, from no new read.
  // The room is held twice: the ref keeps `loadHome` the same, the state tells the roof.
  // A new `onLoad` (the keeper's samples switched, #1249) reads it anew.
  // A round with samples saved reads both again, as a new `onLoad` does.
  const [saves, setSaves] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `saves` only asks for a new read
  const readAgain = useCallback((of: RoomId) => onLoad(of), [onLoad, saves]);
  const home = useRef<{ raw: unknown; from: typeof onLoad } | null>(null);
  const reads = useRef(0);
  const [below, setBelow] = useState<{ raw: unknown } | null>(null);
  const [blind, setBlind] = useState(false);
  const keepHome = useCallback(
    (raw: unknown) => {
      home.current = { raw, from: readAgain };
      setBelow(home.current);
    },
    [readAgain],
  );
  const loadHome = useCallback(async () => {
    if (home.current?.from !== readAgain) {
      const mine = ++reads.current;
      try {
        const raw = await readAgain('home');
        // Asked twice, a slow first answer can land after Decorate has changed the room.
        if (home.current?.from !== readAgain && (mine === reads.current || !home.current))
          keepHome(raw);
      } catch (error) {
        // A later read that failed keeps the room that was read.
        if (!home.current) throw error;
        console.warn('The room couldn’t be read again.', error);
      }
    }
    return home.current?.raw;
  }, [readAgain, keepHome]);
  // The roof must know what stands downstairs, also when you open straight on it.
  useEffect(() => {
    if (where !== 'roof') return;
    loadHome().catch((error: unknown) => {
      console.warn('The room couldn’t be read, so the roof isn’t decorated.', error);
      setBlind(true);
    });
  }, [where, loadHome]);
  const loadRoof = useCallback(() => Promise.resolve(open), [open]);
  const downstairs = coming.home ?? (below && (parseLayout(below.raw) ?? STARTER));
  const upstairs = coming.roof ?? open;
  // A roof slow to read is said, and doesn't hold Decorate; a quick one says nothing.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (roof !== null) return;
    const wait = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(wait);
  }, [roof]);
  const reading = roof === null && slow;
  const unreadRoof = roof === 'unread';
  const retried = useRef(false);

  // The offer takes the focus as it opens; closed without a climb, its button takes it back.
  const offer = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asking) title.current?.focus();
    // Bought but unread, there is no button to go back to: the heading takes it. Focus that the
    // player has put elsewhere stays there.
    else if (asked.current && document.activeElement === document.body)
      (offer.current ?? document.querySelector<HTMLElement>('.corner__title'))?.focus();
    asked.current = asking;
  }, [asking]);
  // “Opening…” took the focus with it; the line that no answer came is under the heading.
  useEffect(() => {
    if (roofs.late && document.activeElement === document.body) title.current?.focus();
  }, [roofs.late]);
  // The button that read the roof again has gone: the roof’s own button, or the heading.
  useEffect(() => {
    if (!retried.current || roof === 'unread') return;
    retried.current = false;
    (offer.current ?? document.querySelector<HTMLElement>('.corner__title'))?.focus();
  }, [roof]);

  // A link to the roof waits to hear whether it's open, so the room doesn't flash by first.
  if (roof === null && window.location.hash === '#roof')
    return (
      <PlaceWait of="answer" className="place__loading">
        Opening the doors…
      </PlaceWait>
    );

  /** A climb drops the address's `#roof` or panel, so nothing reopens on the other floor. */
  const go = (to: RoomId) => {
    // WebKit's second tap counts as a first one (#981): it mustn't press the stairs back.
    guardTap();
    dropHash();
    climb(to);
    setLookLost(false);
  };
  const stairs = (to: RoomId, words: string) => (
    // The second tap of a double tap would take you straight back.
    <Button kind="plain" onClick={(e) => e.detail < 2 && go(to)}>
      {words}
    </Button>
  );

  return (
    <CornerRoom
      {...room}
      extras={extras}
      key={where}
      where={where}
      onLoad={where === 'roof' ? loadRoof : loadHome}
      elsewhere={
        where === 'home'
          ? unreadRoof || reading
            ? downstairs &&
              // A late save: what stood here before it, or will after, isn’t up there.
              maybeUpThere(
                room.owned ?? [],
                downstairs,
                below && (parseLayout(below.raw) ?? STARTER),
              )
            : roof && (upstairs?.pieces.map((p) => p.id) ?? [])
          : downstairs
            ? downstairs.pieces.map((p) => p.id)
            : blind
              ? 'unread'
              : null
      }
      roofUnread={where === 'home' && (reading ? 'loading' : unreadRoof)}
      roofLine={
        where !== 'home'
          ? ''
          : reading
            ? READING_ROOF
            : unreadRoof && roofs.rereading
              ? REREADING_ROOF
              : roofs.said === UNREAD_ROOF
                ? UNREAD_ROOF
                : ''
      }
      roofAsked={where === 'home' && roofs.rereading !== null}
      onDecorated={where === 'roof' ? roofs.setRoof : keepHome}
      onReread={() => {
        setSaves((n) => n + 1);
        roofs.reread();
      }}
      friends={guests.filter((g) => g.room === where)}
      // Friends are told nothing of a roof you haven't got.
      onMove={where === 'roof' && roofs.sample ? undefined : move}
      whoIsHome={companyLine(guests, where)}
      news={news}
      // While it reads again, “Reload the page to see it” waits.
      note={[lookLost, roofs.said === UNREAD_ROOF || roofs.rereading ? '' : roofs.said]
        .filter(Boolean)
        .join(' ')}
      sampleRoof={where === 'roof' && roofs.sample}
      // A step on: an older line has been seen.
      onStep={() => {
        roofs.hush();
        setLookLost(false);
      }}
      more={
        where === 'roof' ? (
          stairs('home', 'Down to your room')
        ) : open ? (
          stairs('roof', 'Up to the roof')
        ) : unreadRoof ? (
          <Button
            kind="plain"
            busy={!!roofs.rereading}
            onClick={() => {
              retried.current = true;
              roofs.retry();
            }}
          >
            Try again for the roof
          </Button>
        ) : roof === 'closed' && onOpenRoof ? (
          <Button
            ref={offer}
            kind="plain"
            data-roof
            aria-expanded={asking}
            onClick={() => setAsking(!asking)}
          >
            The roof…
          </Button>
        ) : null
      }
      over={
        asking && (
          <div className="corner__offer" onKeyDown={(e) => e.key === 'Escape' && setAsking(false)}>
            <Panel title="The roof" titleRef={title}>
              <RoofOffer
                gems={roofs.said === UNREAD_PURSE ? null : gems}
                unread={roofs.said === UNREAD_PURSE}
                opening={roofs.opening}
                late={roofs.late}
                onOpen={() => {
                  // A panel named in the address would open again over the new roof.
                  dropHash();
                  void roofs.open();
                }}
                onLater={() => setAsking(false)}
                press={(props, main) => <Button kind={main ? 'main' : 'plain'} {...props} />}
              />
            </Panel>
          </div>
        )
      }
    />
  );
}
