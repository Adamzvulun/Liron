// The layouts of Haggle (#1962): the app's own Market, board and buttons, and the new parts drawn
// here. Nothing plays and nothing is asked: each state is in the address (shot.cjs has them all).
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '../../../../src/core/fonts.ts';
import '../../../../src/core/theme.css';
import '../../../../src/core/grounds.css';
import '../../../../src/core/App.css';
import '../../../../src/core/city/city.css';
import '../../../../src/core/player/settings.css';
import '../../../../src/core/ui/leaveRound.css';
import { PlaceScreen, StepBack } from '../../../../src/core/city/PlaceScreen.tsx';
import { StationPicture } from '../../../../src/core/places/StationPicture.tsx';
import { Button, ButtonLink } from '../../../../src/core/ui/Button.tsx';
import { Panel } from '../../../../src/core/ui/Panel.tsx';
import { PlaceWait } from '../../../../src/core/ui/PlaceWait.tsx';
import { CoinIcon } from '../../../../src/core/player/icons.tsx';
import { Market } from '../../../../src/core/player/Market.tsx';
import { WareThing } from '../../../../src/core/player/WareThing.tsx';
import { DEFAULT_LOOK } from '../../../../src/core/avatar/looks.ts';
import { codeFor } from '../../../../src/subjects/morse/code.ts';
import './haggle.css';

const ask = new URLSearchParams(location.search);
const at = ask.get('at') ?? 'start';
const morse = ask.has('morse');
const writing = ask.has('writing') || at === 'mute';

// ---------------------------------------------------------------- the stall

const WARES = [
  ['tarboosh', 'gear', 'head', 60],
  ['robe', 'gear', 'torso', 180],
  ['indigo-dye', 'color', null, 60],
  ['streak-shield', 'functional', null, 120],
  ['home-chair', 'furniture', null, 60],
] as const;
/** `before`, `won`, `lost`, or a refusal said on a ware. */
const stall = ask.get('stall') ?? 'before';

function Stall() {
  const [spots, setSpots] = useState<Record<string, HTMLElement>>({});
  useEffect(() => {
    const look = setInterval(() => {
      const found = [...document.querySelectorAll<HTMLElement>('[data-price]')];
      if (found.length < 5) return;
      clearInterval(look);
      setSpots(Object.fromEntries(found.map((f) => [f.dataset.price, f])));
    }, 50);
    return () => clearInterval(look);
  }, []);
  const day = stall === 'won' || stall === 'lost' || stall === 'changed';
  const notes = {
    before: 'You can haggle over one of them each day.',
    after: (name: string) => `You haggled over one today: ${name}. You can haggle again tomorrow.`,
  };
  const said: Record<string, string> = {
    changed: 'Nothing was bought: the price is 180 gold again.',
    today: 'You already haggled today, in another window.',
  };
  const spot = (id: string) => spots[id];
  const robe = spot('robe')?.closest('li')?.querySelector('.market__said');
  const note = spot('robe')?.closest('section')?.querySelector('.panel__note');
  return (
    <>
      <Market
        stall={{
          day: '2027-01-02',
          wares: WARES.map(([id, kind, slot, price]) => ({
            id, kind, slot, rarity: 'common', owned: id === 'tarboosh', affordable: true,
            price: id === 'robe' && stall === 'won' ? 144 : price,
          })),
        }}
        look={DEFAULT_LOOK}
        gold={Number(ask.get('gold') ?? 300)}
        onLoad={async () => true}
        onBuy={async () => null}
        onRoom={async () => null}
        giving={{ friends: [{ id: 'a', name: 'Noor' }], give: async () => null }}
      />
      {note && createPortal(<> {day || stall === 'today' ? notes.after(stall === 'today' ? 'Indigo dye' : 'Scholar’s robe') : notes.before}</>, note)}
      {robe && said[stall] && createPortal(said[stall], robe)}
      {WARES.filter(([id]) => id !== 'tarboosh').map(([id]) => {
        const li = spot(id);
        if (!li) return null;
        if (day || stall === 'today')
          return stall === 'won' && id === 'robe'
            ? createPortal(<span className="market__was">Was 180</span>, li, id)
            : null;
        return createPortal(
          <Button kind="quiet" className="market__haggle" data-ware={id} aria-label={`Haggle over ${id}`}
            busy={stall === 'asking' && id === 'robe'}>
            Haggle
          </Button>,
          li,
          id,
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- parts

const Tick = () => (
  <svg className="haggle__sign" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 5 5 9-11" /></svg>
);
const Dash = () => (
  <svg className="haggle__sign" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
);

type Mark = 'caught' | 'missed' | 'now' | 'next';
const SAYS: Record<Mark, string> = { caught: 'caught', missed: 'not caught', now: 'now', next: 'to come' };
const Marks = ({ of }: { of: Mark[] }) => (
  <ol className="haggle__marks" aria-label="The five prices">
    {of.map((m, i) => (
      <li key={i} className={`haggle__mark is-${m}`}>
        {m === 'caught' ? <Tick /> : m === 'missed' ? <Dash /> : null}
        <span className="visually-hidden">{SAYS[m]}</span>
      </li>
    ))}
  </ol>
);

const Speaker = ({ playing }: { playing?: boolean }) => (
  <svg className={`haggle__speaker${playing ? ' is-playing' : ''}`} viewBox="0 0 32 24" aria-hidden="true">
    <path d="M3 9h5l7-6v18l-7-6H3z" />
    <path className="wave" d="M20 8.5a5 5 0 0 1 0 7" />
    <path className="wave" d="M24.5 5a10 10 0 0 1 0 14" />
  </svg>
);

/** What the subject hands over as the writing of a price. */
const Written = () =>
  morse ? (
    <>
      {[...(ask.get('price') ?? '95')].map((d, i) => (
        <span key={i} className="haggle__digit" role="img" aria-label={[...codeFor(d)!].map((m) => (m === '-' ? 'dash' : 'dot')).join(' ')}>
          {[...codeFor(d)!].map((m, j) => <span key={j} className={m === '-' ? 'dash' : 'dot'} />)}
        </span>
      ))}
    </>
  ) : (
    <>
      <span lang="ar" dir="rtl">خمسين</span>
      <span>xamsīn</span>
    </>
  );
const PRICE = morse ? (ask.get('price') ?? '95') : '50';

const Switch = () => (
  <div className="settings__row haggle__row">
    <label className="settings__press" htmlFor="w">Show it in writing</label>
    <input id="w" className="settings__switch" type="checkbox" role="switch" defaultChecked={writing && at !== 'mute'} />
  </div>
);

const ware = (
  <span className="haggle__ware">
    Scholar’s robe {at !== 'won' && <span><CoinIcon /> 180</span>}
  </span>
);
const Thing = () => (
  <div className="haggle__thing"><WareThing id="robe" look={DEFAULT_LOOK} /></div>
);
const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <Panel title={title} className="haggle" aside={ware}>
    <div className="haggle__body haggle__body--card">{children}</div>
  </Panel>
);

// ---------------------------------------------------------------- the states

const Start = () => (
  <Card title="Haggle">
    <Thing />
    <p>
      The merchant says five prices, one at a time. Type each one as a number. Catch 3, and you pay
      144 gold for it today, not 180.
    </p>
    <p className="panel__note">One haggle a day. Leaving before the end doesn’t use it up.</p>
    {at === 'both' && (
      <fieldset className="haggle__speaks">
        <legend>He says them in</legend>
        <label><input type="radio" name="s" defaultChecked /> Arabic</label>
        <label><input type="radio" name="s" /> Morse code</label>
      </fieldset>
    )}
    <Switch />
    <Button>Start</Button>
  </Card>
);

const Few = () => (
  <Card title="Haggle">
    <Thing />
    <p>The merchant says prices, and you type the number. First you need a few numbers:</p>
    {(at === 'few' || at === 'few-arabic') && (
      <p>
        <strong>In Arabic, 5 numbers.</strong> You have met 2. One to ten are under “Counting”,
        at the coffee corner.
      </p>
    )}
    {(at === 'few' || at === 'few-morse') && (
      <p>
        <strong>In Morse, 2 digits.</strong> You know the 5. The 9 comes in Lesson 26.
      </p>
    )}
    <div className="haggle__ways">
      {(at === 'few' || at === 'few-arabic') && <ButtonLink href="/caravanserai">To the Caravanserai</ButtonLink>}
      {(at === 'few' || at === 'few-morse') && (
        <ButtonLink href="/tower" kind={at === 'few' ? 'plain' : 'main'}>To the Signal Tower</ButtonLink>
      )}
    </div>
  </Card>
);

const told = at === 'right' || at === 'wrong' || at === 'last';
function Play() {
  const marks: Mark[] =
    at === 'right' ? ['caught', 'missed', 'caught', 'next', 'next']
    : at === 'wrong' ? ['caught', 'missed', 'missed', 'next', 'next']
    : at === 'last' ? ['caught', 'missed', 'caught', 'missed', 'caught']
    : ['caught', 'missed', 'now', 'next', 'next'];
  return (
    <Panel title="Haggle" className="haggle" aside={ware}>
      <div className="haggle__body">
        <div className="haggle__top">
          <p>Price {at === 'last' ? 5 : 3} of 5</p>
          <Marks of={marks} />
        </div>
        {at === 'mute' ? (
          <p role="status">The recording couldn’t play, so here it is in writing.</p>
        ) : (
          <>
            <Button kind="plain" className="haggle__hear" busy={at === 'fetching'}>
              <Speaker playing={at === 'says'} /> {at === 'fetching' ? 'One moment…' : 'Hear again'}
            </Button>
            {!told && <Switch />}
          </>
        )}
        {told ? (
          <>
            <div className={`haggle__told${at === 'wrong' ? '' : ' is-right'}`} role="status">
              <p className="haggle__verdict">
                {at !== 'wrong' && <Tick />}
                <span>{at === 'wrong' ? `Not ${morse ? 65 : 15}. He said ${PRICE}.` : `Right: ${PRICE}`}</span>
              </p>
              <div className="haggle__writing"><Written /></div>
            </div>
            <Button>{at === 'last' ? 'See your price' : 'Next price'}</Button>
          </>
        ) : (
          <>
            {writing && <div className="haggle__writing"><Written /></div>}
            <form className="haggle__answer" onSubmit={(e) => e.preventDefault()}>
              <label htmlFor="p">Which price did he say?</label>
              <input id="p" className="panel__input haggle__field" type="text" inputMode="numeric" pattern="[0-9]*"
                maxLength={3} autoComplete="off" enterKeyHint="done" aria-describedby="e" defaultValue={ask.get('typed') ?? ''} />
              <Button type="submit">Answer</Button>
              <p id="e" className="haggle__empty" role="status">{at === 'empty' ? 'Type the price as a number first.' : ''}</p>
            </form>
          </>
        )}
      </div>
    </Panel>
  );
}

const WON: Mark[] = ['caught', 'missed', 'caught', 'caught', 'caught'];
const LOST: Mark[] = ['caught', 'missed', 'missed', 'missed', 'caught'];
function End() {
  const back = <Button>Back to the stall</Button>;
  if (at === 'won')
    return (
      <Card title="4 of 5 caught">
        <Marks of={WON} />
        <Thing />
        <p className="haggle__price">
          <span><span className="visually-hidden">Was </span><s>180</s></span>
          <strong><span className="visually-hidden">Now </span><CoinIcon /> 144</strong>
        </p>
        <p>That’s 36 gold less. The price holds today, for one purchase.</p>
        {back}
      </Card>
    );
  if (at === 'lost')
    return (
      <Card title="2 of 5 caught">
        <Marks of={LOST} />
        <Thing />
        <p>It takes 3 to bring a price down, so this one stays at 180 gold. You can haggle again tomorrow.</p>
        {back}
      </Card>
    );
  if (at === 'settling')
    return (
      <Card title="4 of 5 caught">
        <Marks of={WON} />
        <Thing />
        <PlaceWait of="answer" className="haggle__wait">Settling the price…</PlaceWait>
      </Card>
    );
  if (at === 'noanswer')
    return (
      <Card title="4 of 5 caught">
        <Marks of={WON} />
        <Thing />
        <p role="alert">
          No answer came, so the price isn’t settled yet. Check your connection and ask again. This
          haggle still counts only once.
        </p>
        <Button>Ask again</Button>
      </Card>
    );
  const WHY: Record<string, string> = {
    'refused-today': 'You already haggled today, in another window, so the price stays at 180 gold.',
    'refused-day':
      'It’s a new day, and this is no longer on the stall. This haggle didn’t count: you can haggle over one of today’s wares.',
    'refused-owned': 'This is already yours. This haggle didn’t count: you can haggle over another ware.',
  };
  return (
    <Card title="No new price">
      <Thing />
      <p role="alert">{WHY[at]}</p>
      {back}
    </Card>
  );
}

const Fetch = () => (
  <Card title="Haggle">
    <Thing />
    {at === 'loading' ? (
      <PlaceWait of="answer" className="haggle__wait">Reading the merchant’s prices…</PlaceWait>
    ) : (
      <>
        <p role="alert">The merchant’s prices couldn’t be read. Check your connection.</p>
        <Button>Try again</Button>
      </>
    )}
  </Card>
);

const SCREENS: [RegExp, () => ReactNode][] = [
  [/^(start|both)$/, Start],
  [/^few/, Few],
  [/^(loading|failed)$/, Fetch],
  [/^(won|lost|settling|noanswer|refused.*)$/, End],
  [/./, Play],
];
const Screen = SCREENS.find(([r]) => r.test(at))![1];
const back = () => {};
createRoot(document.getElementById('root')!).render(
  <PlaceScreen place="market" wide>
    <StationPicture place="market" plain />
    {at === 'stall' ? <Stall /> : <><StepBack to="Market" onBack={back} /><Screen /></>}
    {ask.has('leaving') && (
      <p className="leave-round" role="status" style={{ top: 'var(--leave)' }}>
        This round isn’t finished. Keep playing, or go back again to leave without it.
      </p>
    )}
  </PlaceScreen>,
);
