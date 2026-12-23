import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../auth/supabase.ts';
import {
  GIFT_WAIT_MS,
  MAX_GEMS,
  MAX_GOLD,
  MAX_NOTE,
  giftArgs,
  giftKey,
  giftPaid,
  giftRefusal,
  refusalText,
} from './playerGift.ts';
import { NAMES } from './players.ts';
import { send } from './messageApi.ts';
import { manageUser } from './requests.ts';

type Client = Pick<SupabaseClient, 'rpc' | 'auth'>;
/** What must be typed to delete: the player’s name, or “delete” when they have none. */
const confirmWord = (name: string) => name || 'delete';
type Result = { ok: boolean; text: string } | null;

export function PlayerActionsView({
  name,
  deleting,
  typed,
  gone,
  busy,
  roads,
  asking,
  gold,
  gems,
  note,
  valid,
  giving,
  giftResult,
  result,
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
  deleting: boolean;
  typed: string;
  gone: boolean;
  busy: boolean;
  roads: readonly { subject: string }[];
  asking: string | null;
  gold: string;
  gems: string;
  note: string;
  valid: boolean;
  giving: boolean;
  giftResult: Result;
  result: Result;
  onAsk: (subject: string | null) => void;
  onReset: (subject: string) => void;
  onField: (f: 'gold' | 'gems' | 'note', v: string) => void;
  onGift: () => void;
  onAccess: (on: boolean) => void;
  onDeleteAsk: (asking: boolean) => void;
  onTyped: (v: string) => void;
  onDelete: () => void;
}) {
  if (gone) return <p role="status">{result?.text}</p>;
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
        <div id="gift-answer" className="admin-act__answer">
          <p role="status">{giftResult?.ok ? giftResult.text : ''}</p>
          {giftResult && !giftResult.ok && <p role="alert">{giftResult.text}</p>}
        </div>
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
      </section>
      <section className="admin-card admin-act" aria-labelledby="act-access">
        <h4 id="act-access">Access and account</h4>
        <p>
          Switching access off stops the player signing in until it is on again; a session already
          open ends when its sign-in expires.
        </p>
        <div className="admin-act__row">
          <button
            type="button"
            className="admin__tab"
            disabled={busy}
            onClick={() => onAccess(false)}
          >
            Switch off
          </button>
          <button
            type="button"
            className="admin__tab"
            disabled={busy}
            onClick={() => onAccess(true)}
          >
            Switch on
          </button>
        </div>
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
                disabled={busy || typed !== confirmWord(name)}
                onClick={onDelete}
              >
                Yes, delete
              </button>
              <button
                id="delete-keep"
                type="button"
                className="admin__tab"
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
      </section>
      <p role="status">{result?.ok ? result.text : ''}</p>
      {result && !result.ok && <p role="alert">{result.text}</p>}
    </>
  );
}

export function PlayerActions({
  player,
  name,
  roads,
  client = supabase,
  onManaged,
}: {
  player: string;
  name: string;
  roads: readonly { subject: string }[];
  client?: Client | null;
  /** Tells the page what changed, so its list and header stay true. */
  onManaged?: (action: 'ban' | 'unban' | 'delete') => void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [form, setForm] = useState({ gold: '', gems: '', note: '' });
  const [giving, setGiving] = useState(false);
  const [giftResult, setGiftResult] = useState<Result>(null);
  const [result, setResult] = useState<Result>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState('');
  const [gone, setGone] = useState(false);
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
  const args = giftArgs(player, form.gold, form.gems, form.note);
  const manage = (action: 'ban' | 'unban' | 'delete', ok: string, after?: () => void) => {
    if (!client || busy) return; // a double tap sends once
    setBusy(true);
    setResult(null);
    client.auth
      .getSession()
      .then(({ data }) => {
        if (!data.session) throw new Error('signed out');
        return manageUser(action, player, data.session.access_token);
      })
      .then(() => {
        setResult({ ok: true, text: ok });
        after?.();
        onManaged?.(action);
      })
      .catch((e: unknown) => {
        const text = e instanceof Error ? e.message : '';
        setResult({
          ok: false,
          text: text.endsWith(' 403')
            ? 'Couldn’t do that: this is an admin, or you.'
            : text.endsWith(' 404')
              ? 'That account no longer exists.'
              : 'Couldn’t do that. Try again later.',
        });
      })
      .finally(() => setBusy(false));
  };
  const run = (fn: string, a: Record<string, unknown>, ok: string) => {
    if (!client || busy) return; // a double tap sends once
    setBusy(true);
    setResult(null);
    send(client, fn, a)
      .then(() => {
        setResult({ ok: true, text: ok });
      })
      .catch((e: unknown) =>
        setResult({ ok: false, text: refusalText(e instanceof Error ? e.message : '') }),
      )
      .finally(() => setBusy(false));
  };
  const give = () => {
    if (!client || busy || !args) return; // a double tap sends once
    const key = giftKey(args);
    const was = form;
    const gift = `${args.p_gold} gold and ${args.p_gems} gems`;
    setBusy(true);
    setGiving(true);
    setGiftResult(null);
    send(client, 'admin_gift', { ...args, p_key: key }, AbortSignal.timeout(GIFT_WAIT_MS))
      .then(() => {
        giftPaid(args);
        setGiftResult({ ok: true, text: `Gave ${gift}.` });
        // Only what was sent is cleared: what was typed meanwhile stays.
        setForm((o) => ({
          gold: o.gold === was.gold ? '' : o.gold,
          gems: o.gems === was.gems ? '' : o.gems,
          note: o.note === was.note ? '' : o.note,
        }));
      })
      .catch((e: unknown) =>
        setGiftResult({
          ok: false,
          text: giftRefusal(e instanceof Error ? e.message : '', gift),
        }),
      )
      .finally(() => {
        setBusy(false);
        setGiving(false);
      });
  };
  return (
    <PlayerActionsView
      name={name}
      deleting={deleting}
      typed={typed}
      gone={gone}
      busy={busy}
      roads={roads}
      asking={asking}
      {...form}
      valid={args !== null}
      giving={giving}
      giftResult={giftResult}
      result={result}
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
      onAccess={(on) => manage(on ? 'unban' : 'ban', on ? 'Access is on.' : 'Access is off.')}
      onDeleteAsk={(a) => {
        setDeleting(a);
        setTyped('');
        setFocus({ id: a ? 'delete-name' : 'delete-ask' });
      }}
      onTyped={setTyped}
      onDelete={() =>
        typed === confirmWord(name) &&
        manage('delete', `Deleted ${name || 'the account'}.`, () => setGone(true))
      }
      onField={(f, v) => setForm((o) => ({ ...o, [f]: v }))}
      onGift={give}
    />
  );
}
