import { useEffect, useState, type FormEvent } from 'react';
import type { Db } from '../auth/db.ts';
import { supabase } from '../auth/supabase.ts';
import { subjects } from '../../subjects/index.ts';
import { guardTap } from '../player/useDialogFocus.ts';
import { DAILY_GOAL_CHOICES } from '../progress/economy.ts';
import { useDraft } from './draft.ts';
import { STORIES } from './history.ts';
import { send } from './messageApi.ts';
import { SIGNED_OUT, trouble, waiting } from './noAnswer.ts';
import { Answer } from './PlayerActions.tsx';
import '../player/settings.css';

/** admin_player_settings(). */
export type Settings = { name: string; goal: number; off: string[] };
/** As admin_set_player takes it; `setting` is 'name', 'goal' or a story's id. */
export type Change = { setting: string; value: string };
type Card = 'name' | 'goal' | 'stories';
const cardOf = (setting: string): Card =>
  setting === 'name' || setting === 'goal' ? setting : 'stories';
const MAX_NAME = 40;

/** The player's own name field: trimmed, and runs of spaces made one. */
export const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ');

/** What a typed value would change, or null when it is what they have already. */
export function changeOf(now: Settings, setting: string, value: string): Change | null {
  if (setting === 'name') {
    const clean = cleanName(value);
    return value === now.name || clean === now.name ? null : { setting, value: clean };
  }
  const had =
    setting === 'goal' ? String(now.goal) : now.off.includes(setting) ? 'off' : ('on' as string);
  return value === had ? null : { setting, value };
}

export const changed = (now: Settings, { setting, value }: Change): Settings =>
  setting === 'name'
    ? { ...now, name: value }
    : setting === 'goal'
      ? { ...now, goal: Number(value) }
      : {
          ...now,
          off: [...now.off.filter((s) => s !== setting), ...(value === 'off' ? [setting] : [])],
        };

const story = (id: string) => STORIES[id] ?? id;
const quoted = (name: string) =>
  name ? (
    <>
      “<bdi>{name}</bdi>”
    </>
  ) : (
    '(no name)'
  );

export function question(now: Settings, { setting, value }: Change) {
  if (setting === 'name')
    return (
      <>
        Change their name from {quoted(now.name)} to {quoted(value)}?
      </>
    );
  if (setting === 'goal') return `Change their daily goal from ${now.goal} to ${value} minutes?`;
  return `Switch ${story(setting)} ${value} for them?`;
}

export function doneText({ setting, value }: Change): string {
  if (setting === 'name') return `Changed their name to ${value ? `“${value}”` : '(no name)'}.`;
  if (setting === 'goal') return `Changed their daily goal to ${value} minutes.`;
  return `Switched ${story(setting)} ${value}.`;
}

export function failText(message: string): string {
  const why = trouble(message);
  if (why === 'signedOut') return `${SIGNED_OUT}, so nothing was changed.`;
  return why === 'noAnswer'
    ? 'No answer. That may have gone through.'
    : 'Couldn’t change that. Try again later.';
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
  busy,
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
  busy: boolean;
  result: Result;
  onDraft: (name: string) => void;
  onAsk: (setting: string, value: string) => void;
  onKeep: () => void;
  onYes: () => void;
}) {
  const goals = [...new Set<number>([...DAILY_GOAL_CHOICES, settings.goal])].sort((a, b) => a - b);
  const on = subjects.filter((s) => !settings.off.includes(s.id));
  const foot = (card: Card) => (
    <>
      {asking && cardOf(asking.setting) === card && (
        <div className="admin-settings__ask">
          <p role="status">{question(settings, asking)}</p>
          <div className="admin-act__row">
            <button type="button" className="admin__tab" onClick={onYes}>
              Yes, change
            </button>
            <button id="setting-keep" type="button" className="admin__tab" onClick={onKeep}>
              Keep
            </button>
          </div>
        </div>
      )}
      <Answer id={`set-${card}-answer`} result={result?.card === card ? result : null} />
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
            maxLength={MAX_NAME}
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
  const [draft, setDraft] = useState<string | null>(null);
  const [asking, setAsking] = useState<Change | null>(null);
  const [busy, setBusy] = useState(false);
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
  }, [client, player, changes]);
  useEffect(() => {
    if (focus) document.getElementById(focus.id)?.focus();
  }, [focus]);
  useEffect(() => {
    if (result)
      document.getElementById(`set-${result.card}-answer`)?.scrollIntoView({ block: 'nearest' });
  }, [result]);
  useDraft(
    'setting',
    !busy && typeof settings !== 'string' && !!changeOf(settings, 'name', draft ?? settings.name),
  );
  const heading = <h3 className="admin-keeper__h">Settings</h3>;
  if (typeof settings === 'string')
    return (
      <>
        {heading}
        {settings === 'loading' ? (
          <p role="status">Loading their settings…</p>
        ) : (
          <p role="alert">Couldn’t load this player’s settings.</p>
        )}
      </>
    );
  const yes = () => {
    if (!client || !asking || busy) return;
    const change = asking;
    const card = cardOf(change.setting);
    // The second of a double tap comes after the question has gone: it presses nothing.
    guardTap();
    setAsking(null);
    setFocus({ id: triggerId(change) });
    setBusy(true);
    setResult(null);
    const args = { p_player: player, p_setting: change.setting, p_value: change.value };
    send(client, 'admin_set_player', args, waiting())
      .then(() => {
        setSettings((s) => (typeof s === 'string' ? s : changed(s, change)));
        if (change.setting === 'name') setDraft(null);
        setResult({ card, ok: true, text: doneText(change) });
      })
      .catch((e: unknown) => {
        console.warn('player: setting', e);
        setResult({ card, ok: false, text: failText(e instanceof Error ? e.message : '') });
      })
      .finally(() => {
        setBusy(false);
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
        busy={busy}
        result={result}
        onDraft={(name) => {
          setDraft(name);
          // The question named what was typed before.
          if (asking?.setting === 'name') setAsking(null);
        }}
        onAsk={(setting, value) => {
          const change = changeOf(settings, setting, value);
          if (busy || !change) return;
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
