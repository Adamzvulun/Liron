import { LoadFailed } from './LoadFailed.tsx';
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import type { Db } from '../auth/db.ts';
import { supabase } from '../auth/supabase.ts';
import { Button } from '../ui/Button.tsx';
import { serviceLines, type Services, type ServicesSource } from '../services.ts';
import { SIGNED_OUT, trouble, waiting } from './noAnswer.ts';
import { SignInAgain } from './SignInAgain.tsx';
// The switch's look is Settings' own.
import '../player/settings.css';

type Client = Pick<Db, 'rpc'>;
const SWITCHES = { songs: 'Songs', say: 'Say it', sing: 'Sing it back' } as const;
type Service = keyof typeof SWITCHES;
/** True is resting. */
type Resting = Record<Service, boolean>;

/** What the server holds, or null when it can't be read. */
async function readSwitches(client: Client): Promise<Resting | null> {
  try {
    const { data, error } = await client.rpc('admin_service_switches').abortSignal(waiting());
    if (error) return null;
    const rows = (data ?? []) as { service: string; resting: unknown }[];
    const out: Partial<Resting> = {};
    for (const service of Object.keys(SWITCHES) as Service[]) {
      const resting = rows.find((r) => r.service === service)?.resting;
      if (typeof resting !== 'boolean') return null;
      out[service] = resting;
    }
    return out as Resting;
  } catch {
    return null;
  }
}

/** Why the flip has no clean answer, or null when the database took it. */
async function setService(client: Client, service: Service, resting: boolean) {
  try {
    const { error } = await client
      .rpc('admin_set_service', { p_service: service, p_resting: resting })
      .abortSignal(waiting());
    return error ? trouble(error.message) : null;
  } catch (e) {
    return trouble(String(e));
  }
}

const FAILED = {
  signedOut: `${SIGNED_OUT}, so the switch can’t be changed.`,
  noAnswer: 'No answer. The switch shows what the site holds now.',
  refused: 'That switch didn’t change. Try again.',
  unsure: 'The switch may not have changed.',
};

/** The keeper's switches for the paid services (#862). */
export function ServiceSwitches({ client = supabase }: { client?: Client | null }) {
  const [state, setState] = useState<Resting | 'loading' | 'error'>(client ? 'loading' : 'error');
  const [busy, setBusy] = useState<ReadonlySet<Service>>(new Set());
  const [failed, setFailed] = useState('');
  const [reading, setReading] = useState(false);
  /** When a retry brought the switches back: a double tap's second tap must not land on one. */
  const [readAt, setReadAt] = useState(-Infinity);
  const box = useRef<HTMLDivElement>(null);
  const was = useRef(state);
  useEffect(() => {
    const before = was.current;
    was.current = state;
    // A press swapped the switches and “Try again”, taking the focused one with it. Never on the
    // first read, and never from somewhere the keeper moved to.
    if (before === 'loading' || (before === 'error') === (state === 'error')) return;
    if (document.activeElement === document.body)
      box.current?.querySelector<HTMLElement>('input, button')?.focus();
  }, [state]);
  useEffect(() => {
    if (!client) return;
    let live = true;
    void readSwitches(client).then((s) => live && setState(s ?? 'error'));
    return () => {
      live = false;
    };
  }, [client]);

  const flip = async (service: Service, resting: boolean) => {
    if (!client) return;
    setBusy((b) => new Set(b).add(service));
    setFailed('');
    const why = await setService(client, service, resting);
    // Read again whatever the answer: a lost one may have been done.
    const now = await readSwitches(client);
    setState((s) =>
      now && typeof s === 'object' ? { ...s, [service]: now[service] } : (now ?? 'error'),
    );
    // With nothing read back, no switch shows what the site holds: only what can't be known.
    if (why) setFailed(FAILED[why === 'noAnswer' && !now ? 'unsure' : why]);
    setBusy((b) => new Set([...b].filter((x) => x !== service)));
  };

  const retry = async () => {
    if (!client) return;
    setReading(true);
    const now = await readSwitches(client);
    setReading(false);
    if (!now) return;
    setReadAt(performance.now());
    setFailed('');
    setState(now);
  };

  const onFlip = (service: Service, e: ChangeEvent<HTMLInputElement>) => {
    const press = e.nativeEvent as MouseEvent;
    // A double tap's second tap would flip it straight back; keys (detail 0) work at once.
    if (press.detail > 0) {
      if (press.timeStamp - readAt < 500) return;
      if (press.timeStamp - Number(e.target.dataset.at) < 500) return;
      e.target.dataset.at = String(press.timeStamp);
    }
    if (!busy.has(service)) void flip(service, !e.target.checked);
  };

  // Signed out, that alone is said: reading again can't help until they sign in.
  const out = failed === FAILED.signedOut;
  return (
    <div ref={box}>
      <p className="admin__hint">
        Switch one off to rest it for every player, until you switch it back on.
      </p>
      {state === 'loading' ? (
        <p className="admin__loading" role="status">
          Reading the switches…
        </p>
      ) : state === 'error' ? (
        !out && (
          <>
            <p role="alert">Couldn’t read the switches.{failed && ` ${failed}`}</p>
            <Button
              kind="plain"
              className="admin-retry"
              busy={reading}
              onClick={() => void retry()}
            >
              {reading ? 'Reading…' : 'Try again'}
            </Button>
          </>
        )
      ) : (
        (Object.keys(SWITCHES) as Service[]).map((service) => (
          <div key={service} className="admin-switch">
            <span id={`switch-${service}`}>{SWITCHES[service]}</span>
            <span className="admin-switch__state">
              {busy.has(service) ? 'Saving…' : state[service] ? 'Resting' : 'On'}
            </span>
            <input
              className="settings__switch"
              type="checkbox"
              role="switch"
              aria-labelledby={`switch-${service}`}
              checked={!state[service]}
              {...(busy.has(service) && { 'aria-busy': true, 'aria-disabled': true })}
              onChange={(e) => onFlip(service, e)}
            />
          </div>
        ))
      )}
      {failed && (state !== 'error' || out) && <p role="alert">{failed}</p>}
      <SignInAgain after={failed} />
    </div>
  );
}

/** Which of the site's AI services have a key (#316): the keeper can act on it, a player can't (#969). */
export function ServicesView({
  data,
  children,
  onRetry,
}: {
  onRetry?: () => void;
  data: Services | null | 'error';
  children?: ReactNode;
}) {
  return (
    // Usage's box above, so the two headings match.
    <section className="admin-usage" aria-labelledby="admin-services-h">
      <h2 id="admin-services-h">Services</h2>
      {data === null ? (
        <p className="admin__loading" role="status">
          Checking services…
        </p>
      ) : data === 'error' ? (
        <LoadFailed onRetry={onRetry}>Couldn’t check the services.</LoadFailed>
      ) : (
        <ul className="admin-services">
          {serviceLines(data).map((s) => (
            <li key={s.name}>
              {s.name}: {s.ready ? 'set up' : 'not set up on this site'}
            </li>
          ))}
        </ul>
      )}
      <p className="admin__hint">
        Say it sends Groq a recording when a player presses for it, or at each Stop when meeting or
        saying a phrase, or saying a word in a lesson, once they have said yes.
      </p>
      {children}
    </section>
  );
}

export function ServicesPanel({ source }: { source?: ServicesSource }) {
  const [data, setData] = useState<Services | null | 'error'>(source ? null : 'error');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    void source?.().then((s) => live && setData(s ?? 'error'));
    return () => {
      live = false;
    };
  }, [source, tries]);
  return (
    <ServicesView
      data={data}
      onRetry={
        source
          ? () => {
              setData(null);
              setTries((n) => n + 1);
            }
          : undefined
      }
    >
      <ServiceSwitches />
    </ServicesView>
  );
}
