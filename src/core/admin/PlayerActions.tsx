import { useEffect, useRef, useState, type Ref } from 'react';
import { ownSession } from '../auth/pageAccount.ts';
import type { Db } from '../auth/db.ts';
import { supabase } from '../auth/supabase.ts';
import {
  GIFT_WAIT_MS,
  MAX_GEMS,
  MAX_GOLD,
  MAX_NOTE,
  giftArgs,
  giftFor,
  giftPaid,
  giftProblem,
  giftRefusal,
  maybePaid,
  notPaid,
  refusalText,
} from './playerGift.ts';
import { NAMES } from './players.ts';
import { giftAmounts } from './history.ts';
import { send } from './messageApi.ts';
import { manageUser } from './requests.ts';
import { holdDraft, useDraft } from './draft.ts';
import { SIGNED_OUT, trouble, waiting, within } from './noAnswer.ts';
import { SignInAgain } from './SignInAgain.tsx';

type Client = Pick<Db, 'rpc' | 'auth'>;
export type Unknown = 'access' | 'delete';
/** What must be typed to delete: the player’s name, or “delete” when they have none. */
const confirmWord = (name: string) => name || 'delete';
type Result = { ok: boolean; text: string } | null;
/** The card an action was pressed in, where its answer goes. */
type Card = 'reset' | 'access' | 'delete';

/** Always on the page, so a screen reader hears it fill. */
export function Answer({
  id,
  result,
  ref,
}: {
  id: string;
  result: Result;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div id={id} ref={ref} className="admin-act__answer">
      <p role="status">{result?.ok ? result.text : ''}</p>
      {result && !result.ok && <p role="alert">{result.text}</p>}
      <SignInAgain after={result?.text} />
    </div>
  );
}

export function PlayerActionsView({
  name,
  banned,
  unsure,
  switchingOff,
  onSwitchOff,
  deleting,
  typed,
  gone,
  deleted,
  busy,
  erasing,
  roads,
  asking,
  gold,
  gems,
  note,
  valid,
  giving,
  giftResult,
  result,
  answerRef,
  onAsk,
  onReset,
  onField,
  onGift,
  onAccess,
  onDeleteAsk,
  onTyped,
  onDelete,
}: {
  name: string;
  /** Whether their access is off, when the room knows. */
  banned?: boolean;
  /** An access switch got no answer, or a server’s giving up: it may or may not have changed. */
  unsure?: boolean;
  /** Switch off is being asked about. */
  switchingOff?: boolean;
  onSwitchOff?: (asking: boolean) => void;
  deleting: boolean;
  typed: string;
  gone: boolean;
  /** The list, read again, no longer has them (a delete whose answer was lost). */
  deleted?: boolean;
  busy: boolean;
  /** The delete is on its way. */
  erasing?: boolean;
  roads: readonly { subject: string }[];
  asking: string | null;
  gold: string;
  gems: string;
  note: string;
  valid: boolean;
  giving: boolean;
  giftResult: Result;
  result: (NonNullable<Result> & { card: Card }) | null;
  /** The gift’s answer on the page, to tell whether the keeper can see it. */
  answerRef?: Ref<HTMLDivElement>;
  onAsk: (subject: string | null) => void;
  onReset: (subject: string) => void;
  onField: (f: 'gold' | 'gems' | 'note', v: string) => void;
  onGift: () => void;
  onAccess: (on: boolean) => void;
  onDeleteAsk: (asking: boolean) => void;
  onTyped: (v: string) => void;
  onDelete: () => void;
}) {
  const answer = (card: Card) => (
    <Answer id={`${card}-answer`} result={result?.card === card ? result : null} />
  );
  if (gone || deleted)
    return (
      <p id="deleted-note" role="status" tabIndex={-1}>
        {gone ? result?.text : `${name || 'The account'} was deleted.`}
      </p>
    );
  // The switch that applies; both where the room doesn't know which.
  const sides = banned === undefined || unsure ? [false, true] : [banned];
  return (
    <>
      <h3 className="admin-keeper__h">Things you can do</h3>
      <section className="admin-card admin-act" aria-labelledby="act-gift">
        <h4 id="act-gift">Give gold or gems</h4>
        <div className="admin-act__fields">
          <label htmlFor="gift-gold">Gold (0 to {MAX_GOLD})</label>
          <input
            id="gift-gold"
            type="number"
            min={0}
            max={MAX_GOLD}
            value={gold}
            onChange={(e) => onField('gold', e.target.value)}
          />
          <label htmlFor="gift-gems">Gems (0 to {MAX_GEMS})</label>
          <input
            id="gift-gems"
            type="number"
            min={0}
            max={MAX_GEMS}
            value={gems}
            onChange={(e) => onField('gems', e.target.value)}
          />
          <label htmlFor="gift-note">Why (kept in the log)</label>
          <input
            id="gift-note"
            type="text"
            maxLength={MAX_NOTE}
            value={note}
            onChange={(e) => onField('note', e.target.value)}
          />
        </div>
        <button
          type="button"
          className="admin__tab admin__tab--primary"
          // Not `disabled`: that drops keyboard focus while the gift is on its way.
          aria-disabled={!valid || busy || undefined}
          onClick={onGift}
        >
          {giving ? 'Giving…' : 'Give'}
        </button>
        <Answer id="gift-answer" result={giftResult} ref={answerRef} />
      </section>
      <section className="admin-card admin-act" aria-labelledby="act-reset">
        <h4 id="act-reset">Reset a road</h4>
        <p>Clears where the player is on the road. Their XP stays.</p>
        <ul className="admin-act__list">
          {roads.map(({ subject }) => (
            <li key={subject}>
              {asking === subject ? (
                <>
                  <span role="status">Reset {NAMES[subject] ?? subject} for this player?</span>{' '}
                  <button
                    type="button"
                    className="admin__tab"
                    aria-disabled={busy || undefined}
                    onClick={() => onReset(subject)}
                  >
                    Yes, reset
                  </button>{' '}
                  <button
                    id="reset-keep"
                    type="button"
                    className="admin__tab"
                    onClick={() => onAsk(null)}
                  >
                    Keep
                  </button>
                </>
              ) : (
                <button
                  id={`reset-${subject}`}
                  type="button"
                  className="admin__tab"
                  onClick={() => onAsk(subject)}
                >
                  Reset {NAMES[subject] ?? subject}
                </button>
              )}
            </li>
          ))}
        </ul>
        {answer('reset')}
      </section>
      <section className="admin-card admin-act" aria-labelledby="act-access">
        <h4 id="act-access">Access and account</h4>
        <p>
          Switching access off stops the player signing in until it is on again; a session already
          open ends when its sign-in expires.
        </p>
        <div className="admin-act__row">
          {switchingOff ? (
            <>
              <span id="access-ask">Switch off access for {name || 'this player'}?</span>
              <button
                type="button"
                className="admin__tab"
                aria-describedby="access-ask"
                onClick={() => onAccess(false)}
              >
                Yes, switch off
              </button>
              <button
                id="access-keep"
                type="button"
                className="admin__tab"
                aria-describedby="access-ask"
                onClick={() => onSwitchOff?.(false)}
              >
                Keep
              </button>
            </>
          ) : (
            sides.map((on) => {
              // A lone button keeps its element as it changes over, and so the focus. Of two, that
              // is Switch off: a list read late must not put the focus on “Switch on” (#1415).
              const first = sides.length === 1 || !on;
              return (
                <button
                  key={first ? 'now' : 'other'}
                  id={first ? 'access-switch' : undefined}
                  type="button"
                  className="admin__tab"
                  // Not `disabled`, as with Give.
                  aria-disabled={busy || undefined}
                  onClick={() => (on ? onAccess(true) : busy || onSwitchOff?.(true))}
                >
                  {on ? 'Switch on' : 'Switch off'}
                </button>
              );
            })
          )}
        </div>
        {answer('access')}
      </section>
      <section className="admin-danger" aria-labelledby="act-danger">
        <h4 id="act-danger">Danger</h4>
        <p>Deleting a player removes their account and all their progress for good.</p>
        {deleting ? (
          <div className="admin-act__fields">
            <label htmlFor="delete-name">
              Delete this account for good? Type {name ? 'the player’s name' : 'the word'},{' '}
              {confirmWord(name)}, to confirm.
            </label>
            <input
              id="delete-name"
              type="text"
              autoComplete="off"
              value={typed}
              onChange={(e) => onTyped(e.target.value)}
            />
            <div className="admin-act__row">
              <button
                type="button"
                className="admin__tab admin-danger__go"
                disabled={typed !== confirmWord(name)}
                // Not `disabled` while it is sent: that would drop the keyboard's place.
                aria-disabled={busy || undefined}
                onClick={onDelete}
              >
                Yes, delete
              </button>
              <button
                id="delete-keep"
                type="button"
                className="admin__tab"
                // It can’t take back what is sent.
                aria-disabled={erasing || undefined}
                onClick={() => onDeleteAsk(false)}
              >
                Keep
              </button>
            </div>
          </div>
        ) : (
          <button
            id="delete-ask"
            type="button"
            className="admin__tab admin-danger__go"
            onClick={() => onDeleteAsk(true)}
          >
            Delete account
          </button>
        )}
        {answer('delete')}
      </section>
    </>
  );
}

export function PlayerActions({
  player,
  name,
  banned,
  roads,
  deleted,
  client = supabase,
  unknown,
  onLost,
  onManaged,
  onGifted,
  onChanged,
}: {
  player: string;
  name: string;
  banned?: boolean;
  roads: readonly { subject: string }[];
  deleted?: boolean;
  client?: Client | null;
  /** What an earlier call with no answer left unknown: the page keeps it while this is closed. */
  unknown?: Unknown;
  /** A switch or a delete got no answer: it may or may not have happened. */
  onLost?: (what: Unknown) => void;
  /** Tells the page what changed, so its list and header stay true. */
  onManaged?: (action: 'ban' | 'unban' | 'delete') => void;
  /** A gift was paid: the amounts shown are old. */
  onGifted?: () => void;
  /** A gift, reset or access switch was answered, or wasn't: it may have gone through either way. */
  onChanged?: () => void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [form, setForm] = useState({ gold: '', gems: '', note: '' });
  const [giving, setGiving] = useState(false);
  const [giftResult, setGiftResult] = useState<Result>(null);
  const [result, setResult] = useState<(NonNullable<Result> & { card: Card }) | null>(null);
  const answer = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState('');
  const [gone, setGone] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [switchingOff, setSwitchingOff] = useState(false);
  const [unsure, setUnsure] = useState(false);
  // The road's button and its confirm swap places, so focus follows: to Keep, then back.
  const [focus, setFocus] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (focus) document.getElementById(focus.id)?.focus();
  }, [focus, asking]);
  // The answer comes into view by the smallest scroll, with no motion. Focus stays on Give, so no
  // field (or a phone's keyboard) takes its place.
  useEffect(() => {
    if (giftResult) document.getElementById('gift-answer')?.scrollIntoView({ block: 'nearest' });
  }, [giftResult]);
  useEffect(() => {
    if (result)
      document.getElementById(`${result.card}-answer`)?.scrollIntoView({ block: 'nearest' });
  }, [result]);
  // A “Gave …” that arrived out of sight: its key is forgotten once it has been on screen.
  const unseen = useRef<object | null>(null);
  useEffect(() => {
    if (!answer.current) return;
    const watch = new IntersectionObserver((seen) => {
      if (!unseen.current || !seen.some((e) => e.isIntersecting)) return;
      giftPaid(unseen.current);
      unseen.current = null;
    });
    watch.observe(answer.current);
    return () => watch.disconnect();
  }, []);
  const args = giftArgs(player, form.gold, form.gems, form.note);
  useDraft(
    'gift',
    !gone && !deleted && !giving && !!(form.gold || form.gems || form.note),
    !!args && maybePaid(args),
  );
  // The buttons the keyboard was on are gone with them.
  useEffect(() => {
    if (deleted && !gone) document.getElementById('deleted-note')?.focus();
  }, [deleted, gone]);
  const manage = (action: 'ban' | 'unban' | 'delete', ok: string, after?: () => void) => {
    if (!client || busy) return; // a double tap sends once
    setBusy(true);
    setErasing(action === 'delete');
    setResult(null);
    const card = action === 'delete' ? 'delete' : 'access';
    const late = waiting();
    // Leaving doesn’t stop a delete, and its answer would be lost: held past this page’s closing.
    const release = action === 'delete' ? holdDraft('delete') : undefined;
    const call = ownSession(client).then((session) => {
      if (!session) throw new Error('signed out');
      return manageUser(action, player, session.access_token, undefined, late);
    });
    within(call, late)
      .then(() => {
        setResult({ card, ok: true, text: ok });
        if (action !== 'delete') setUnsure(false);
        after?.();
        onManaged?.(action);
      })
      .catch((e: unknown) => {
        console.warn(`player: ${action}`, e);
        const text = e instanceof Error ? e.message : '';
        const why = late.aborted ? 'noAnswer' : trouble(text);
        if (why === 'noAnswer') {
          if (card === 'access') setUnsure(true);
          onLost?.(card);
        }
        setResult({
          card,
          ok: false,
          text:
            why === 'signedOut'
              ? `${SIGNED_OUT}, so nothing was changed.`
              : why === 'noAnswer'
                ? 'No answer. That may have gone through.'
                : text.endsWith(' 403')
                  ? 'Couldn’t do that: this is an admin, or you.'
                  : text.endsWith(' 404')
                    ? 'That account no longer exists.'
                    : 'Couldn’t do that. Try again later.',
        });
        // Nobody is there: they leave the list, as after a delete.
        if (text.endsWith(' 404')) {
          setGone(true);
          setFocus({ id: 'deleted-note' });
          onManaged?.('delete');
        }
      })
      .finally(() => {
        release?.();
        setBusy(false);
        setErasing(false);
        if (action !== 'delete') onChanged?.();
        // The list too: an unanswered call may have gone through, and an older read of it,
        // answering late, must not put the row back.
        onGifted?.();
      });
  };
  const run = (fn: string, a: Record<string, unknown>, ok: string) => {
    if (!client || busy) return; // a double tap sends once
    setBusy(true);
    setResult(null);
    send(client, fn, a, waiting())
      .then(() => {
        setResult({ card: 'reset', ok: true, text: ok });
      })
      .catch((e: unknown) => {
        console.warn('player: reset', e);
        const message = e instanceof Error ? e.message : '';
        const why = trouble(message);
        setResult({
          card: 'reset',
          ok: false,
          text:
            why === 'signedOut'
              ? `${SIGNED_OUT}, so nothing was reset.`
              : why === 'noAnswer'
                ? 'No answer. The road may have been reset.'
                : refusalText(message),
        });
      })
      .finally(() => {
        setBusy(false);
        onChanged?.();
      });
  };
  const give = () => {
    if (!client || busy) return; // a double tap sends once
    if (!args) {
      // A second press on the emptied form keeps “Gave …”, or the keeper may give twice.
      if (giftResult?.ok && !form.gold && !form.gems && !form.note) return;
      setGiftResult({ ok: false, text: giftProblem(form.gold, form.gems, form.note) });
      return;
    }
    unseen.current = null;
    const sent = giftFor(args);
    const was = form;
    const gift = giftAmounts(args.p_gold, args.p_gems).join(' and ');
    if (sent.late) {
      // Say so and send nothing. The form empties, so a double tap can’t send a second one.
      giftPaid(args);
      setForm({ gold: '', gems: '', note: '' });
      setGiftResult({
        ok: true,
        text: `Your earlier gift of ${gift} with that reason had already gone through, so nothing more was sent. To give it a second time, fill it in again.`,
      });
      return;
    }
    sent.tries++;
    setBusy(true);
    setGiving(true);
    setGiftResult(null);
    send(client, 'admin_gift', { ...args, p_key: sent.key }, AbortSignal.timeout(GIFT_WAIT_MS))
      .then(() => {
        // Nobody to see it (the page left, or its tab hidden): the key stays, to say so next time.
        if (answer.current?.getClientRects().length) giftPaid(args);
        else {
          sent.late = true;
          unseen.current = args;
        }
        onGifted?.();
        setGiftResult({ ok: true, text: `Gave ${gift}.` });
        // Only what was sent is cleared: what was typed meanwhile stays.
        setForm((o) => ({
          gold: o.gold === was.gold ? '' : o.gold,
          gems: o.gems === was.gems ? '' : o.gems,
          note: o.note === was.note ? '' : o.note,
        }));
      })
      .catch((e: unknown) => {
        const message = e instanceof Error ? e.message : '';
        if (notPaid(message)) sent.tries--;
        setGiftResult({ ok: false, text: giftRefusal(message, gift, sent.tries > 0) });
      })
      .finally(() => {
        setBusy(false);
        setGiving(false);
        onChanged?.();
      });
  };
  return (
    <PlayerActionsView
      name={name}
      banned={banned}
      unsure={unsure || unknown === 'access'}
      switchingOff={switchingOff}
      onSwitchOff={(a) => {
        setSwitchingOff(a);
        setFocus({ id: a ? 'access-keep' : 'access-switch' });
      }}
      deleting={deleting}
      typed={typed}
      gone={gone}
      deleted={deleted}
      busy={busy}
      erasing={erasing}
      roads={roads}
      asking={asking}
      {...form}
      valid={args !== null}
      giving={giving}
      giftResult={giftResult}
      result={result}
      answerRef={answer}
      onAsk={(s) => {
        setAsking(s);
        setFocus({ id: s ? 'reset-keep' : `reset-${asking}` });
      }}
      onReset={(s) => {
        if (busy) return; // the question stays until it can be answered
        setAsking(null);
        setFocus({ id: `reset-${s}` });
        run('admin_reset_progress', { p_player: player, p_subject: s }, `Reset ${NAMES[s] ?? s}.`);
      }}
      onAccess={(on) => {
        if (busy) return; // the question stays until it can be answered
        // The pressed button may go: the question's Yes, or Switch on beside Switch off when unsure.
        setSwitchingOff(false);
        setFocus({ id: 'access-switch' });
        manage(on ? 'unban' : 'ban', on ? 'Access is on.' : 'Access is off.');
      }}
      onDeleteAsk={(a) => {
        if (erasing) return;
        setDeleting(a);
        setTyped('');
        setFocus({ id: a ? 'delete-name' : 'delete-ask' });
      }}
      onTyped={setTyped}
      onDelete={() =>
        typed === confirmWord(name) &&
        manage('delete', `Deleted ${name || 'the account'}.`, () => {
          setGone(true);
          setFocus({ id: 'deleted-note' });
        })
      }
      onField={(f, v) => setForm((o) => ({ ...o, [f]: v }))}
      onGift={give}
    />
  );
}
