import { LoadFailed } from './LoadFailed.tsx';
import { useEffect, useState, type FormEvent } from 'react';
import type { Db } from '../auth/db.ts';
import { supabase } from '../auth/supabase.ts';
import { subjects } from '../../subjects/index.ts';
import { cleanName, MAX_NAME_LENGTH } from '../progress/store.ts';
import { guardTap } from '../player/useDialogFocus.ts';
import { DAILY_GOAL_CHOICES } from '../progress/economy.ts';
import { useDraft } from './draft.ts';
import { send } from './messageApi.ts';
import { waiting } from './noAnswer.ts';
import { Answer } from './PlayerActions.tsx';
import {
  cardOf,
  changed,
  changeOf,
  doneText,
  failText,
  story,
  type Card,
  type Change,
  type Settings,
} from './playerSettings.ts';
import '../player/settings.css';

const quoted = (name: string) =>
  name ? (
    <>
      “<bdi>{name}</bdi>”
    </>
  ) : (
    '(no name)'
  );

function question(now: Settings, { setting, value }: Change) {
  if (setting === 'name')
    return (
      <>
        Change their name from {quoted(now.name)} to {quoted(value)}?
      </>
    );
  if (setting === 'goal') return `Change their daily goal from ${now.goal} to ${value} minutes?`;
  return `Switch ${story(setting)} ${value} for them?`;
}

/** The control that asked, where the focus goes back. */
const triggerId = ({ setting, value }: Change) =>
  setting === 'name'
    ? 'set-name'
    : setting === 'goal'
      ? `set-goal-${value}`
      : `set-story-${setting}`;

type Result = { card: Card; ok: boolean; text: string } | null;

export function SettingsView({
  settings,
  draft,
  asking,
  sending,
  result,
  onDraft,
  onAsk,
  onKeep,
  onYes,
}: {
  settings: Settings;
  /** The name as typed; null while nothing is. */
  draft: string | null;
  asking: Change | null;
  /** The change on its way. */
  sending: Change | null;
  result: Result;
  onDraft: (name: string) => void;
  onAsk: (setting: string, value: string) => void;
  onKeep: () => void;
  onYes: () => void;
}) {
  const goals = [...new Set<number>([...DAILY_GOAL_CHOICES, settings.goal])].sort((a, b) => a - b);
  const busy = !!sending;
  const on = subjects.filter((s) => !settings.off.includes(s.id));
  const foot = (card: Card) => (
    <>
      {asking && cardOf(asking.setting) === card && (
        <div className="admin-settings__ask">
          <p id="setting-question" role="status">
            {question(settings, asking)}
          </p>
          <div className="admin-act__row">
            <button type="button" className="admin__tab" onClick={onYes}>
              Yes, change
            </button>
            <button
              id="setting-keep"
              type="button"
              className="admin__tab"
              // The question is filled before it shows, so it may not be announced by itself.
              aria-describedby="setting-question"
              onClick={onKeep}
            >
              Keep
            </button>
          </div>
        </div>
      )}
      <Answer
        id={`set-${card}-answer`}
        result={
          sending && cardOf(sending.setting) === card
            ? { ok: true, text: 'Saving…' }
            : result?.card === card
              ? result
              : null
        }
      />
    </>
  );
  return (
    <>
      <section className="admin-card admin-act">
        <h4>Name</h4>
        <form
          className="admin-act__fields"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            onAsk('name', draft ?? settings.name);
          }}
        >
          <label htmlFor="set-name-field">Shown name</label>
          <input
            id="set-name-field"
            type="text"
            dir="auto"
            autoComplete="off"
            maxLength={MAX_NAME_LENGTH}
            value={draft ?? settings.name}
            onChange={(e) => onDraft(e.target.value)}
          />
          <div className="admin-act__row">
            <button
              id="set-name"
              type="submit"
              className="admin__tab"
              // Not `disabled`: that drops keyboard focus while it is on its way.
              aria-disabled={busy || undefined}
            >
              Change
            </button>
          </div>
        </form>
        {foot('name')}
      </section>
      <section className="admin-card admin-act">
        <h4 id="set-goal-head">Daily goal</h4>
        <div
          className="admin-act__row admin-settings__goals"
          role="group"
          aria-labelledby="set-goal-head"
        >
          {goals.map((m) => (
            <button
              key={m}
              id={`set-goal-${m}`}
              type="button"
              className="admin__tab"
              aria-pressed={m === settings.goal}
              aria-disabled={busy || undefined}
              onClick={() => onAsk('goal', String(m))}
            >
              {m} minutes a day
            </button>
          ))}
        </div>
        {foot('goal')}
      </section>
      <section className="admin-card admin-act">
        <h4>Stories</h4>
        <div>
          {subjects.map(({ id }) => {
            const isOn = !settings.off.includes(id);
            const stays = isOn && on.length === 1;
            return (
              <div key={id} className="admin-switch">
                <label htmlFor={`set-story-${id}`}>{story(id)}</label>
                <span className="admin-switch__state" aria-hidden="true">
                  {isOn ? 'On' : 'Off'}
                </span>
                <input
                  id={`set-story-${id}`}
                  className="settings__switch"
                  type="checkbox"
                  role="switch"
                  checked={isOn}
                  aria-describedby={stays ? 'set-story-stays' : undefined}
                  aria-disabled={stays || busy || undefined}
                  onChange={() => !stays && onAsk(id, isOn ? 'off' : 'on')}
                />
              </div>
            );
          })}
        </div>
        {on.length === 1 && <p id="set-story-stays">At least one story stays on.</p>}
        {foot('stories')}
      </section>
    </>
  );
}

export function PlayerSettings({
  player,
  changes,
  client = supabase,
  onChanged,
}: {
  player: string;
  /** Counts what the keeper did on this page: each one asks again. */
  changes: number;
  client?: Pick<Db, 'rpc'> | null;
  /** A change was answered, or wasn't: what is shown about them may be old. */
  onChanged: () => void;
}) {
  const [settings, setSettings] = useState<Settings | 'loading' | 'error'>(
    client ? 'loading' : 'error',
  );
  const [tries, setTries] = useState(0);
  const [draft, setDraft] = useState<string | null>(null);
  const [asking, setAsking] = useState<Change | null>(null);
  /** The change on its way. */
  const [sending, setSending] = useState<Change | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [focus, setFocus] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (!client) return;
    let live = true;
    const failed = (e: unknown) => {
      if (!live) return;
      console.warn('player: settings', e);
      // Settings already shown outlive a failed second read.
      setSettings((s) => (typeof s === 'string' ? 'error' : s));
    };
    void Promise.resolve(client.rpc('admin_player_settings', { p_id: player })).then(
      ({ data, error }) => {
        if (error || !data) failed(error);
        else if (live) setSettings(data as Settings);
      },
      failed,
    );
    return () => {
      live = false;
    };
  }, [client, player, changes, tries]);
  useEffect(() => {
    if (focus) document.getElementById(focus.id)?.focus();
  }, [focus]);
  useEffect(() => {
    if (result)
      document.getElementById(`set-${result.card}-answer`)?.scrollIntoView({ block: 'nearest' });
  }, [result]);
  // And “Saving…”, after the focus above has moved.
  useEffect(() => {
    if (sending)
      document
        .getElementById(`set-${cardOf(sending.setting)}-answer`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [sending]);
  // What is on its way counts as saved: a name typed since, or beside it, would be lost.
  const then = typeof settings !== 'string' && sending ? changed(settings, sending) : settings;
  useDraft('setting', typeof then !== 'string' && !!changeOf(then, 'name', draft ?? then.name));
  const heading = <h3 className="admin-keeper__h">Settings</h3>;
  if (typeof settings === 'string')
    return (
      <>
        {heading}
        {settings === 'loading' ? (
          <p className="admin__loading" role="status">
            Loading their settings…
          </p>
        ) : (
          <LoadFailed
            onRetry={
              client
                ? () => {
                    setSettings('loading');
                    setTries((n) => n + 1);
                  }
                : undefined
            }
          >
            Couldn’t load this player’s settings.
          </LoadFailed>
        )}
      </>
    );
  const yes = () => {
    if (!client || !asking || sending) return;
    const change = asking;
    const card = cardOf(change.setting);
    // The second of a double tap comes after the question has gone: it presses nothing.
    guardTap();
    setAsking(null);
    setFocus({ id: triggerId(change) });
    setSending(change);
    setResult(null);
    const args = { p_player: player, p_setting: change.setting, p_value: change.value };
    send(client, 'admin_set_player', args, waiting())
      .then(() => {
        setSettings((s) => (typeof s === 'string' ? s : changed(s, change)));
        // Typed over while it was on its way: that stays.
        if (change.setting === 'name')
          setDraft((d) => (d !== null && cleanName(d) === change.value ? null : d));
        setResult({ card, ok: true, text: doneText(change) });
      })
      .catch((e: unknown) => {
        console.warn('player: setting', e);
        setResult({ card, ok: false, text: failText(e instanceof Error ? e.message : '') });
      })
      .finally(() => {
        setSending(null);
        onChanged();
      });
  };
  return (
    <>
      {heading}
      <SettingsView
        settings={settings}
        draft={draft}
        asking={asking}
        sending={sending}
        result={result}
        onDraft={(name) => {
          setDraft(name);
          // The question named what was typed before.
          if (asking?.setting === 'name') setAsking(null);
        }}
        onAsk={(setting, value) => {
          const change = changeOf(settings, setting, value);
          if (sending || !change) return;
          // Asking scrolls Keep into view: the second of a double tap would land on the next
          // control. The room guards its buttons, but not a switch.
          guardTap();
          setResult(null);
          setAsking(change);
          setFocus({ id: 'setting-keep' });
        }}
        onKeep={() => {
          if (!asking) return;
          setAsking(null);
          setFocus({ id: triggerId(asking) });
        }}
        onYes={yes}
      />
    </>
  );
}
