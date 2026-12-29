import { LoadFailed } from './LoadFailed.tsx';
import { useEffect, useRef, useState } from 'react';
import { ownSession } from '../auth/pageAccount.ts';
import type { Db } from '../auth/db.ts';
import { supabase } from '../auth/supabase.ts';
import { dayText, initials } from './players.ts';
import { SIGNED_OUT, trouble, waiting, within } from './noAnswer.ts';
import { SignInAgain } from './SignInAgain.tsx';
import { acceptRequest, declineRequest, loadRequests, type SignUp } from './requests.ts';

/** How a card's Accept went; 'silent' is no answer yet, 'gone' a request already cleared. */
export type Answer = 'sending' | 'silent' | 'failed' | 'out' | 'sent' | 'already' | 'gone';

const WORDS: Record<Answer, string> = {
  sending: '', // the button says it
  silent: 'No answer yet. The invite may have gone out.',
  failed: 'Couldn’t send the invite. Try again.',
  out: `${SIGNED_OUT}, so no invite was sent.`,
  sent: 'Invite sent.',
  already: 'Already a player: no new invite was sent, and the request is cleared.',
  gone: 'This request is already cleared. The invite may have gone out.',
};
/** Nothing left to press, and no longer waiting. */
const isDone = (a?: Answer) => a === 'sent' || a === 'already' || a === 'gone';
const waitingIn = (rows: SignUp[], answers: Partial<Record<string, Answer>>) =>
  rows.filter((r) => !isDone(answers[r.id])).length;
/** How many cards show before “Show all” (the approved picture). */
const FOLDED = 2;
/** Folded: every card whose Accept is under way or answered, and the first two of the rest. */
function foldedRows(
  rows: SignUp[],
  answers: Partial<Record<string, Answer>>,
  dropped?: ReadonlySet<string>,
) {
  let rest = 0;
  return rows.filter((r) => (answers[r.id] ? !dropped?.has(r.id) : rest++ < FOLDED));
}
/** Whether folding hides a card still waiting. */
const hides = (rows: SignUp[], answers: Partial<Record<string, Answer>>, shown: SignUp[]) =>
  rows.some((r) => !isDone(answers[r.id]) && !shown.includes(r));
const ACCEPT_WAIT_MS = 15_000;

/** The list read again, keeping the cards whose Accept is under way or answered. */
function readAgain(old: SignUp[], fresh: SignUp[], answers: Partial<Record<string, Answer>>) {
  const next = [...fresh];
  old.forEach((r, i) => {
    const a = answers[r.id];
    if (a && a !== 'failed' && !next.some((n) => n.id === r.id)) next.splice(i, 0, r);
  });
  return next;
}

/** The fold button can go with what an answer brings: its focus moves to the heading. */
const left = (el: HTMLButtonElement | null) => () => {
  if (el === document.activeElement) document.getElementById('req-heading')?.focus();
};

/** null: still loading; 'error': the load failed. */
export function RequestsView({
  rows,
  asking,
  failed,
  answers = {},
  all = false,
  dropped,
  declining,
  failedName,
  onAll,
  onAsk,
  onAccept,
  onDecline,
  onRetry,
}: {
  onRetry?: () => void;
  rows: SignUp[] | null | 'error';
  asking: string | null;
  /** A decline that didn’t go through; 'out' when the sign-in ran out, 'maybe' with no answer. */
  failed: boolean | 'out' | 'maybe';
  /** How each card's Accept went. */
  answers?: Partial<Record<string, Answer>>;
  /** Whether every card shows, or only the first two. */
  all?: boolean;
  /** Answered cards that “Show fewer” put away. */
  dropped?: ReadonlySet<string>;
  /** Cards whose decline is on its way. */
  declining?: ReadonlySet<string>;
  /** Whose decline `failed` is about. */
  failedName?: string;
  onAll?: () => void;
  /** `back`: the row to hand focus to when asking is cancelled. */
  onAsk: (id: string | null, back?: string) => void;
  onAccept?: (id: string) => void;
  onDecline: (id: string) => void;
}) {
  if (rows === null) return <p className="place__loading">Loading requests…</p>;
  if (rows === 'error')
    return <LoadFailed onRetry={onRetry}>Couldn’t load the requests.</LoadFailed>;
  const waiting = waitingIn(rows, answers);
  const shown = all ? rows : foldedRows(rows, answers, dropped);
  return (
    <>
      <h2 id="req-heading" tabIndex={-1}>
        {waiting} waiting
      </h2>
      {failed && (
        <p role="alert">
          {failed === 'out'
            ? `${SIGNED_OUT}, so ${failedName ? `${failedName} wasn’t` : 'nothing was'} declined.`
            : failed === 'maybe'
              ? `No answer. ${failedName || 'It'} may have been declined.`
              : failedName
                ? `Couldn’t decline ${failedName}. Try again.`
                : 'Couldn’t do that one. Try again.'}
        </p>
      )}
      <SignInAgain after={failed === 'out' ? SIGNED_OUT : ''} />

      {shown.length === 0 && waiting === 0 ? (
        <p>No one is waiting.</p>
      ) : (
        <ul className="admin-cards">
          {shown.map((r) => (
            <li key={r.id} className="admin-card">
              <div className="admin-card__top">
                <span className="admin-card__av" aria-hidden="true">
                  {initials(r.name)}
                </span>
                <div>
                  <h3 id={`req-name-${r.id}`} tabIndex={-1}>
                    {r.name}
                  </h3>
                  <p>{r.email}</p>
                  <p>
                    {r.learn ? (
                      <>
                        Wants to learn <b>{r.learn}</b>
                      </>
                    ) : (
                      'Didn’t say what they’d learn'
                    )}
                  </p>
                  <p className="admin-card__meta">
                    Asked <time dateTime={r.created_at}>{dayText(r.created_at)}</time>
                  </p>
                </div>
              </div>
              {/* Always there, so a screen reader hears it fill. */}
              <p role="status" className="admin-card__answer">
                {WORDS[answers[r.id] ?? 'sending']}
                {/* Focus has left the button that says it. */}
                {declining?.has(r.id) && <span className="visually-hidden">Declining…</span>}
              </p>
              <SignInAgain after={WORDS[answers[r.id] ?? 'sending']} />
              {isDone(answers[r.id]) ? null : asking === r.id ? (
                <div className="admin-card__btns">
                  <span role="status" className="admin-card__ask">
                    Decline {r.name}?
                  </span>
                  <button
                    id={`req-yes-${r.id}`}
                    type="button"
                    className="admin__tab"
                    onClick={() => onDecline(r.id)}
                  >
                    Yes, decline
                  </button>
                  <button type="button" className="admin__tab" onClick={() => onAsk(null, r.id)}>
                    Keep
                  </button>
                </div>
              ) : (
                <div className="admin-card__btns">
                  <button
                    id={`req-accept-${r.id}`}
                    type="button"
                    className="admin__tab admin__tab--primary"
                    aria-label={answers[r.id] === 'sending' ? undefined : `Accept ${r.name}`}
                    // Not `disabled`: that would drop the keyboard's place while it waits.
                    aria-disabled={answers[r.id] === 'sending' || declining?.has(r.id) || undefined}
                    onClick={() => onAccept?.(r.id)}
                  >
                    {answers[r.id] === 'sending' ? 'Sending…' : 'Accept'}
                  </button>
                  <button
                    id={`req-decline-${r.id}`}
                    type="button"
                    className="admin__tab"
                    aria-label={declining?.has(r.id) ? undefined : `Decline ${r.name}`}
                    aria-disabled={answers[r.id] === 'sending' || declining?.has(r.id) || undefined}
                    onClick={() => onAsk(r.id)}
                  >
                    {declining?.has(r.id) ? 'Declining…' : 'Decline'}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {(all ? rows.length > FOLDED : hides(rows, answers, shown)) && (
        <button
          id="req-fold"
          ref={left}
          type="button"
          className="admin__tab admin-fold"
          aria-expanded={all}
          onClick={onAll}
        >
          {all ? 'Show fewer' : `Show all ${waiting}`}
        </button>
      )}
    </>
  );
}

export function Requests({
  client = supabase,
  onCount,
  again = 0,
  round = 0,
}: {
  /** Moving, it reads again under what is shown: no loading, and a failure changes nothing. */
  round?: number;
  /** Moving, it asks for the list again: only for one that failed. */
  again?: number;
  client?: Pick<Db, 'rpc' | 'auth'> | null;
  /** Told how many are waiting each time the list is known, or 'error' when it failed (the keeper's People badge and Home). */
  onCount?: (n: number | 'error') => void;
}) {
  const [rows, setRows] = useState<SignUp[] | null | 'error'>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [failed, setFailed] = useState<boolean | 'out' | 'maybe'>(false);
  const [failedName, setFailedName] = useState('');
  const [declining, setDeclining] = useState<ReadonlySet<string>>(new Set());
  // The same, at once: state is too late to stop a double tap.
  const onWay = useRef(new Set<string>());
  /** Cleared here: a list read before that must not bring one back. */
  const removed = useRef(new Set<string>());
  const [all, setAll] = useState(false);
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
  const [answers, setAnswers] = useState<Partial<Record<string, Answer>>>({});
  // The same, for an answer that arrives renders later.
  const latest = useRef<Partial<Record<string, Answer>>>({});
  /** Each card's last press, so an earlier one's late failure doesn't speak for it. */
  const tries = useRef<Record<string, number>>({});
  // What to focus once the view has drawn: a clicked button unmounts, and focus must not fall to <body>.
  const [focus, setFocus] = useState<{ id: string; center?: boolean; top?: number } | null>(null);
  const [loads, setLoads] = useState(0);
  const [asked, setAsked] = useState(again);
  if (asked !== again) {
    setAsked(again);
    setRows(null);
    setLoads((n) => n + 1);
  }
  useEffect(() => {
    if (!client) return;
    let live = true;
    loadRequests(client)
      .then((r) => live && setRows(r))
      .catch(() => live && setRows('error'));
    return () => {
      live = false;
    };
  }, [client, loads]);
  useEffect(() => {
    if (Array.isArray(rows)) onCount?.(waitingIn(rows, answers));
    else if (rows === 'error') onCount?.('error');
  }, [rows, answers, onCount]);
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(focus.id);
    // Back to where it was tapped, under the cards that opened above it: the browser’s anchoring
    // holds a card over them, and Safari may have none. Whatever scrolls takes the difference.
    if (el && focus.top !== undefined)
      for (let box = el.parentElement; box; box = box.parentElement)
        box.scrollTop += el.getBoundingClientRect().top - focus.top;
    el?.focus();
    // The list just shrank above it: bring it back into sight, with the cards over it.
    if (focus.center) el?.scrollIntoView({ block: 'center' });
  }, [focus]);
  const put = (id: string, a: Answer | undefined) => {
    const next = { ...latest.current, [id]: a };
    latest.current = next;
    setAnswers(next);
  };
  const fold = () => {
    setAll(!all);
    if (!all) {
      const top = document.getElementById('req-fold')?.getBoundingClientRect().top;
      return setFocus({ id: 'req-fold', top });
    }
    if (!Array.isArray(rows)) return;
    // Only what is done by now is put away: a late answer must have somewhere to show.
    const done = new Set(rows.filter((r) => isDone(answers[r.id])).map((r) => r.id));
    setDropped(done);
    const button = hides(rows, answers, foldedRows(rows, answers, done));
    setFocus({ id: button ? 'req-fold' : 'req-heading', center: true });
  };
  /** Whether focus is on this card's buttons, which may be about to go. */
  const onCard = (id: string) =>
    ['accept', 'decline', 'yes'].some((b) => document.activeElement?.id === `req-${b}-${id}`);
  const refresh = (say = true) => {
    if (!client) return;
    loadRequests(client).then(
      (read) => {
        const fresh = read.filter((r) => !removed.current.has(r.id));
        setRows((old) => (Array.isArray(old) ? readAgain(old, fresh, latest.current) : fresh));
      },
      (e: unknown) => {
        console.warn('requests: reading them again', e);
        if (!say) return;
        setFailedName('');
        setFailed(true);
      },
    );
  };
  useEffect(() => {
    if (round) refresh(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new round reads again
  }, [round]);
  const ask = (id: string | null, back?: string) => {
    if (id && (onWay.current.has(id) || latest.current[id] === 'sending')) return;
    setAsking(id);
    if (id) setFocus({ id: `req-yes-${id}` });
    else if (back) setFocus({ id: `req-decline-${back}` });
  };
  const decline = (id: string) => {
    // One request, one answer at a time: not while its invite is being sent either.
    if (!client || onWay.current.has(id) || latest.current[id] === 'sending') return;
    onWay.current.add(id);
    setDeclining(new Set(onWay.current));
    setAsking(null);
    setFailed(false);
    setFocus({ id: 'req-heading' });
    const name = Array.isArray(rows) ? (rows.find((r) => r.id === id)?.name ?? '') : '';
    const fail = (why: true | 'out' | 'maybe') => {
      setFailedName(name);
      setFailed(why);
    };
    const drop = () => {
      // The keyboard may have come back to the card, and goes with it.
      if (onCard(id)) setFocus({ id: 'req-heading' });
      removed.current.add(id);
      setRows((r) => (Array.isArray(r) ? r.filter((x) => x.id !== id) : r));
    };
    /** Accept answered, late: the card, and what it says, are Accept’s. */
    const accepting = () => isDone(latest.current[id]);
    /** Cleared, though not by an answer to this press. */
    const cleared = () => {
      // An unanswered Accept cleared it: say so, or the card would be kept as still waiting.
      if (latest.current[id] === 'silent') {
        put(id, 'gone');
        setFocus({ id: `req-name-${id}` });
        return;
      }
      if (!accepting()) {
        put(id, undefined);
        drop();
      }
      // Declined elsewhere: show what is really there. The card is gone even if that read fails.
      refresh(false);
    };
    declineRequest(client, id, waiting())
      .then(() => {
        if (accepting()) return;
        put(id, undefined);
        drop();
      })
      .catch((e: unknown) => {
        console.warn('requests: decline', e);
        const message = e instanceof Error ? e.message : '';
        if (message.includes('no such request')) return cleared();
        const why = trouble(message);
        if (why !== 'noAnswer') return fail(why === 'signedOut' ? 'out' : true);
        // The list tells: a request that left it was declined.
        return within(loadRequests(client), waiting()).then(
          (fresh) => (fresh.some((r) => r.id === id) ? fail('maybe') : cleared()),
          (again: unknown) => {
            console.warn('requests: reading them again', again);
            fail('maybe');
          },
        );
      })
      .finally(() => {
        onWay.current.delete(id);
        setDeclining(new Set(onWay.current));
      });
  };
  const accept = (id: string) => {
    const before = latest.current[id];
    // A double tap sends once, and nothing while this request is being declined.
    if (!client || before === 'sending' || isDone(before) || onWay.current.has(id)) return;
    const press = (tries.current[id] ?? 0) + 1;
    tries.current[id] = press;
    put(id, 'sending');
    setFailed(false);
    const settle = (a: Answer) => {
      if (isDone(a) && onCard(id)) setFocus({ id: `req-name-${id}` });
      put(id, a);
    };
    /** Still this card's news: the last press, and not answered for good. */
    const current = () => tries.current[id] === press && !isDone(latest.current[id]);
    const wait = setTimeout(() => current() && settle('silent'), ACCEPT_WAIT_MS);
    let asked = false;
    ownSession(client)
      .then((session) => {
        if (!session) throw new Error('signed out');
        asked = true;
        return acceptRequest(id, session.access_token);
      })
      .then(({ already }) => {
        // A success from any press counts; “sent” is never taken back.
        if (latest.current[id] !== 'sent') settle(already ? 'already' : 'sent');
      })
      .catch((e: unknown) => {
        console.warn('requests: accept', e);
        if (!current()) return;
        const status = /^accept: (\d+)$/.exec(e instanceof Error ? e.message : '')?.[1];
        if (status === '404') {
          // Gone already: an unanswered press before this one may be why.
          if (before === 'silent') return settle('gone');
          if (onCard(id)) setFocus({ id: 'req-heading' });
          // Out first: with no answer it would take a waiting card's place until the list is read.
          removed.current.add(id);
          setRows((r) => (Array.isArray(r) ? r.filter((x) => x.id !== id) : r));
          put(id, undefined);
          refresh();
          // Sent, with no answer to show for it (the network, or 504): don't say it failed.
        } else if (status === '401' || (e instanceof Error && e.message === 'signed out'))
          settle('out');
        else settle(asked && (!status || status === '504') ? 'silent' : 'failed');
      })
      .finally(() => clearTimeout(wait));
  };
  return (
    <RequestsView
      rows={client ? rows : 'error'}
      asking={asking}
      failed={failed}
      answers={answers}
      all={all}
      dropped={dropped}
      declining={declining}
      failedName={failedName}
      onAll={fold}
      onAsk={ask}
      onAccept={accept}
      onDecline={decline}
      onRetry={
        client
          ? () => {
              setRows(null);
              setLoads((n) => n + 1);
            }
          : undefined
      }
    />
  );
}
