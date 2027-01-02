import { LoadFailed } from './LoadFailed.tsx';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { nextTab, TABS } from './gate.ts';
import { adminStep, type MfaClient, type Step } from './mfa.ts';
import { MfaStep } from './MfaStep.tsx';
import { Errors } from './Errors.tsx';
import type { ServicesSource } from '../services.ts';
import { ServicesPanel } from './Services.tsx';
import { UsagePanel } from './Usage.tsx';
import { Message } from './Message.tsx';
import { Players } from './Players.tsx';
import { Log } from './Log.tsx';
import { Requests } from './Requests.tsx';
import { Messages } from './Messages.tsx';
import { Home } from './Home.tsx';
import { Test } from './Test.tsx';
import { testKept } from './test.ts';
import { useHistoryState } from '../router.ts';
import { playerOf } from './room.ts';
import { Leaving } from './Leaving.tsx';
import './admin.css';

const ICONS: Record<(typeof TABS)[number], string> = {
  Home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  People:
    'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20c0-4 3-6 7-6s7 2 7 6M16 4a3.5 3.5 0 010 7M18 14c2 .7 4 2.5 4 6',
  Health: 'M12 21s-9-5.5-9-12a5 5 0 019-3 5 5 0 019 3c0 6.5-9 12-9 12zM6 12h3l2-3 2 5 1.5-2H18',
  Tools: 'M14 6l4 4M3 21l9-9M12 12l-2-2 6-6 4 4-6 6-2-2',
  Log: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
};

/** Sections per the WAI-ARIA tabs pattern: arrows, Home and End move; only the chosen tab is in the tab order. A bar at the bottom on a phone, a rail at the side from 900 px (admin.css). */
function AdminTabs({ services }: { services?: ServicesSource }) {
  // An opened player, from the history entry (room.ts): People shows them alone.
  const player = playerOf(useHistoryState());
  // Back from a step the keeper opened (#1554) lands on Tools, where it was opened from.
  const [at, setAt] = useState(() => (testKept() ? TABS.indexOf('Tools') : player ? 1 : 0));
  // Back or Forward can change who is open from another section: show it, or nothing seems to happen.
  const [was, setWas] = useState(player);
  if (was !== player) {
    setWas(player);
    setAt(1);
  }
  // Requests waiting, reported by the Requests panel's own load (no second fetch); null until it lands.
  const [waiting, setWaiting] = useState<number | 'error' | null>(null);
  // The same for open messages.
  const [open, setOpen] = useState<number | 'error' | null>(null);
  // Bumped to ask People for a list that failed, from Home.
  const [again, setAgain] = useState({ requests: 0, messages: 0 });
  // The limit Home was pressed for.
  const [limit, setLimit] = useState<{ label: string } | null>(null);
  // Moves each time Home comes back, so what it counts is read again (#1415).
  const [visit, setVisit] = useState({ at, round: 0 });
  if (visit.at !== at) setVisit({ at, round: visit.round + (TABS[at] === 'Home' ? 1 : 0) });
  const known = (n: number | 'error' | null) => (typeof n === 'number' ? n : 0);
  const badge = (name: string) => (name === 'People' ? known(waiting) + known(open) : 0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent) => {
    const to = nextTab(e, at, TABS.length);
    if (to === null) return;
    e.preventDefault();
    setAt(to);
    tabs.current[to]?.focus();
  };
  return (
    <main className="place-screen admin" data-ground="cobble">
      <h1 className="visually-hidden">Admin</h1>
      <Leaving />
      <div role="tablist" aria-label="Admin" className="admin__nav" onKeyDown={onKey}>
        {TABS.map((name, i) => (
          <button
            key={name}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`admin-tab-${name}`}
            aria-selected={i === at}
            aria-controls={`admin-panel-${name}`}
            tabIndex={i === at ? 0 : -1}
            className="admin__navtab"
            onClick={() => setAt(i)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="admin__icon">
              <path d={ICONS[name]} />
            </svg>
            {name}
            {badge(name) > 0 && (
              <span className="admin__badge">
                {badge(name)}
                <span className="visually-hidden"> waiting</span>
              </span>
            )}
          </button>
        ))}
      </div>
      {TABS.map((name, i) => (
        <section
          key={name}
          role="tabpanel"
          id={`admin-panel-${name}`}
          aria-labelledby={`admin-tab-${name}`}
          hidden={i !== at}
          className="admin__panel"
          // The log holds nothing that takes the focus, so the keyboard scrolls it from here.
          tabIndex={name === 'Log' ? 0 : undefined}
        >
          {name === 'Home' ? (
            <Home
              round={visit.round}
              waiting={waiting}
              messages={open}
              recount={(which) => {
                (which === 'requests' ? setWaiting : setOpen)(null);
                setAgain((a) => ({ ...a, [which]: a[which] + 1 }));
              }}
              go={(t, what) => {
                const to = TABS.indexOf(t);
                // Drawn first: a hidden section keeps the place it was scrolled to.
                flushSync(() => setAt(to));
                tabs.current[to]?.focus();
                const shown = document.getElementById(`admin-panel-${t}`);
                if (shown) shown.scrollTop = 0;
                setLimit(what ? { label: what } : null);
              }}
            />
          ) : name === 'People' ? (
            <>
              {/* Hidden, not gone: a card keeps the answer to its Accept. */}
              <div hidden={!!player}>
                <Requests onCount={setWaiting} again={again.requests} round={visit.round} />
                <Messages onCount={setOpen} again={again.messages} round={visit.round} />
              </div>
              <Players active={i === at} />
            </>
          ) : name === 'Health' ? (
            <>
              <Errors />
              <UsagePanel show={limit} />
              <ServicesPanel source={services} />
            </>
          ) : name === 'Tools' ? (
            <>
              <Message />
              <Test />
            </>
          ) : (
            <Log active={i === at} />
          )}
        </section>
      ))}
    </main>
  );
}

/**
 * The door while it is asked at, and when that fails: one box, so the keyboard keeps its place from
 * one to the other. It takes a place that fell (Verify goes with its screen), and once it opens
 * hands it to the sheet's first stop, its ×, unless the screen behind has taken it (#1415).
 */
function Door({ children }: { children: ReactNode }) {
  const at = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = at.current;
    // Not under the opening drawing, where nothing takes it: first.js would give this box, gone by
    // then, in place of the sheet's ×.
    if (
      el &&
      document.activeElement === document.body &&
      getComputedStyle(el).visibility !== 'hidden'
    )
      el.focus();
    return () => {
      if (!el?.contains(document.activeElement)) return;
      const sheet = el.closest('[role="dialog"]');
      // By then the code box has taken its own focus.
      queueMicrotask(() => {
        if (document.activeElement === document.body)
          sheet?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
      });
    };
  }, []);
  return (
    <div ref={at} className="admin-door" tabIndex={-1}>
      {children}
    </div>
  );
}

/** null: still asking. */
export function AdminView({
  step,
  lost,
  client,
  services,
  onStep,
}: {
  step: Step | null;
  lost: ReactNode;
  client: MfaClient | null;
  /** What's switched on, for Health. */
  services?: ServicesSource;
  onStep: () => void;
}): ReactNode {
  if (step === null || step.kind === 'failed')
    return (
      <Door>
        {step ? (
          <LoadFailed onRetry={onStep}>Couldn’t open this door.</LoadFailed>
        ) : (
          <p className="place__loading">Knocking at the door…</p>
        )}
      </Door>
    );
  if (step.kind === 'tabs') return <AdminTabs services={services} />;
  if (step.kind === 'lost' || !client) return lost;
  return (
    <MfaStep
      client={client}
      factorId={step.kind === 'code' ? step.factorId : null}
      onDone={onStep}
    />
  );
}

export function Admin({
  client,
  lost,
  services,
}: {
  client: MfaClient | null;
  lost: ReactNode;
  services?: ServicesSource;
}) {
  const [step, setStep] = useState<Step | null>(client ? null : { kind: 'lost' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!client) return;
    let live = true;
    void adminStep(client).then((s) => live && setStep(s));
    return () => {
      live = false;
    };
  }, [client, round]);
  return (
    <AdminView
      step={step}
      lost={lost}
      client={client}
      services={services}
      onStep={() => {
        setStep(null);
        setRound((n) => n + 1);
      }}
    />
  );
}
