import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { TABS } from './gate.ts';
import { adminStep, type MfaClient, type Step } from './mfa.ts';
import { MfaStep } from './MfaStep.tsx';
import { Errors } from './Errors.tsx';
import { Message } from './Message.tsx';
import { Players } from './Players.tsx';
import { Log } from './Log.tsx';
import { Requests } from './Requests.tsx';
import { Stats } from './Stats.tsx';
import './admin.css';

/** Tabs per the WAI-ARIA pattern: arrows, Home and End move; only the chosen tab is in the tab order. */
function AdminTabs() {
  const [at, setAt] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent) => {
    const to =
      e.key === 'ArrowRight'
        ? (at + 1) % TABS.length
        : e.key === 'ArrowLeft'
          ? (at + TABS.length - 1) % TABS.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? TABS.length - 1
              : null;
    if (to === null) return;
    e.preventDefault();
    setAt(to);
    tabs.current[to]?.focus();
  };
  return (
    <main className="place-screen admin" data-ground="cobble">
      <h1 className="place-screen__title">Admin</h1>
      <div role="tablist" aria-label="Admin" className="admin__tabs" onKeyDown={onKey}>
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
            className="admin__tab"
            onClick={() => setAt(i)}
          >
            {name}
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
        >
          {name === 'Requests' ? (
            <Requests />
          ) : name === 'Stats' ? (
            <Stats />
          ) : name === 'Players' ? (
            <Players />
          ) : name === 'Errors' ? (
            <Errors />
          ) : name === 'Message' ? (
            <Message />
          ) : name === 'Log' ? (
            <Log active={i === at} />
          ) : (
            <p>Nothing here yet: {name.toLowerCase()} is coming.</p>
          )}
        </section>
      ))}
    </main>
  );
}

/** null: still asking. */
export function AdminView({
  step,
  lost,
  client,
  onStep,
}: {
  step: Step | null;
  lost: ReactNode;
  client: MfaClient | null;
  onStep: () => void;
}): ReactNode {
  if (step === null) return <p className="place__loading">Knocking at the door…</p>;
  if (step.kind === 'tabs') return <AdminTabs />;
  if (step.kind === 'lost' || !client) return lost;
  return (
    <MfaStep
      client={client}
      factorId={step.kind === 'code' ? step.factorId : null}
      onDone={onStep}
    />
  );
}

export function Admin({ client, lost }: { client: MfaClient | null; lost: ReactNode }) {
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
      onStep={() => {
        setStep(null);
        setRound((n) => n + 1);
      }}
    />
  );
}
