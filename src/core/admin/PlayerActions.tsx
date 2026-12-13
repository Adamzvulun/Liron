import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../auth/supabase.ts';
import { MAX_GEMS, MAX_GOLD, MAX_NOTE, giftArgs, refusalText } from './playerGift.ts';
import { NAMES } from './players.ts';
import { send } from './messageApi.ts';

type Client = Pick<SupabaseClient, 'rpc'>;
type Result = { ok: boolean; text: string } | null;

export function PlayerActionsView({
  roads,
  asking,
  gold,
  gems,
  note,
  valid,
  result,
  onAsk,
  onReset,
  onField,
  onGift,
}: {
  roads: readonly { subject: string }[];
  asking: string | null;
  gold: string;
  gems: string;
  note: string;
  valid: boolean;
  result: Result;
  onAsk: (subject: string | null) => void;
  onReset: (subject: string) => void;
  onField: (f: 'gold' | 'gems' | 'note', v: string) => void;
  onGift: () => void;
}) {
  return (
    <>
      <h3>Reset a road</h3>
      <p>Clears where the player is on the road. Their XP stays.</p>
      <ul>
        {roads.map(({ subject }) => (
          <li key={subject}>
            {asking === subject ? (
              <>
                <span role="status">Reset {NAMES[subject] ?? subject} for this player?</span>{' '}
                <button type="button" className="admin__tab" onClick={() => onReset(subject)}>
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
      <h3>Give gold or gems</h3>
      <p>
        <label htmlFor="gift-gold">Gold (0 to {MAX_GOLD})</label>{' '}
        <input
          id="gift-gold"
          type="number"
          min={0}
          max={MAX_GOLD}
          value={gold}
          onChange={(e) => onField('gold', e.target.value)}
        />{' '}
        <label htmlFor="gift-gems">Gems (0 to {MAX_GEMS})</label>{' '}
        <input
          id="gift-gems"
          type="number"
          min={0}
          max={MAX_GEMS}
          value={gems}
          onChange={(e) => onField('gems', e.target.value)}
        />
      </p>
      <p>
        <label htmlFor="gift-note">Why (kept in the log)</label>{' '}
        <input
          id="gift-note"
          type="text"
          maxLength={MAX_NOTE}
          value={note}
          onChange={(e) => onField('note', e.target.value)}
        />{' '}
        <button type="button" className="admin__tab" disabled={!valid} onClick={onGift}>
          Give
        </button>
      </p>
      <p role="status">{result?.ok ? result.text : ''}</p>
      {result && !result.ok && <p role="alert">{result.text}</p>}
    </>
  );
}

export function PlayerActions({
  player,
  roads,
  client = supabase,
}: {
  player: string;
  roads: readonly { subject: string }[];
  client?: Client | null;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [form, setForm] = useState({ gold: '', gems: '', note: '' });
  const [result, setResult] = useState<Result>(null);
  const [busy, setBusy] = useState(false);
  // The road's button and its confirm swap places, so focus follows: to Keep, then back.
  const [focus, setFocus] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (focus) document.getElementById(focus.id)?.focus();
  }, [focus, asking]);
  const args = giftArgs(player, form.gold, form.gems, form.note);
  const run = (fn: string, a: Record<string, unknown>, ok: string, after?: () => void) => {
    if (!client || busy) return; // a double tap sends once
    setBusy(true);
    setResult(null);
    send(client, fn, a)
      .then(() => {
        setResult({ ok: true, text: ok });
        after?.();
      })
      .catch((e: unknown) =>
        setResult({ ok: false, text: refusalText(e instanceof Error ? e.message : '') }),
      )
      .finally(() => setBusy(false));
  };
  return (
    <PlayerActionsView
      roads={roads}
      asking={asking}
      {...form}
      valid={args !== null}
      result={result}
      onAsk={(s) => {
        setAsking(s);
        setFocus({ id: s ? 'reset-keep' : `reset-${asking}` });
      }}
      onReset={(s) => {
        setAsking(null);
        setFocus({ id: `reset-${s}` });
        run('admin_reset_progress', { p_player: player, p_subject: s }, `Reset ${NAMES[s] ?? s}.`);
      }}
      onField={(f, v) => setForm((o) => ({ ...o, [f]: v }))}
      onGift={() =>
        args &&
        run('admin_gift', args, `Gave ${args.p_gold} gold and ${args.p_gems} gems.`, () => {
          setForm({ gold: '', gems: '', note: '' });
          setFocus({ id: 'gift-gold' }); // Give is disabled again, so focus would be lost
        })
      }
    />
  );
}
