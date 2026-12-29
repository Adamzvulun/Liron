import { LoadFailed } from './LoadFailed.tsx';
import { useEffect, useRef, useState } from 'react';
import type { Db } from '../auth/db.ts';
import { supabase } from '../auth/supabase.ts';
import { useDraft } from './draft.ts';
import {
  browserOf,
  closeMessage,
  deleteMessage,
  loadMessages,
  type PlayerMessage,
} from './messagesApi.ts';
import { SIGNED_OUT, trouble } from './noAnswer.ts';
import { dayText, initials } from './players.ts';
import { SignInAgain } from './SignInAgain.tsx';

export const MAX_ANSWER = 500;
const KINDS: Record<PlayerMessage['kind'], string> = {
  bug: 'Something is broken',
  idea: 'An idea or a fix',
  other: 'A complaint or something else',
};

/** What a card is waiting for, or why its last press didn’t go through. */
export type Note = 'closing' | 'deleting' | 'failed' | 'silent' | 'out';
const WORDS: Record<Note, string> = {
  closing: '', // the button says it
  deleting: '',
  failed: 'Couldn’t do that. Try again.',
  silent: 'No answer yet. It may have gone through. You can try again.',
  out: `${SIGNED_OUT}, so nothing was changed.`,
};
const busy = (n?: Note) => n === 'closing' || n === 'deleting';

/** null: still loading; 'error': the load failed. */
export function MessagesView({
  rows,
  drafts = {},
  notes = {},
  said = '',
  asking = null,
  closed = false,
  onDraft,
  onClose,
  onAsk,
  onDelete,
  onFold,
  onRetry,
}: {
  onRetry?: () => void;
  rows: PlayerMessage[] | null | 'error';
  /** The answers being typed, by message. */
  drafts?: Partial<Record<string, string>>;
  notes?: Partial<Record<string, Note>>;
  /** How the last message that left its place went. */
  said?: string;
  /** The message whose delete is being asked about. */
  asking?: string | null;
  /** Whether the closed ones show. */
  closed?: boolean;
  onDraft?: (id: string, text: string) => void;
  onClose?: (id: string) => void;
  /** `back`: the message whose Delete gets the focus again. */
  onAsk?: (id: string | null, back?: string) => void;
  onDelete?: (id: string) => void;
  onFold?: () => void;
}) {
  if (rows === null) return <p className="place__loading">Loading messages…</p>;
  if (rows === 'error')
    return <LoadFailed onRetry={onRetry}>Couldn’t load the messages.</LoadFailed>;
  const open = rows.filter((m) => !m.closed_at);
  const done = rows
    .filter((m) => m.closed_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const card = (m: PlayerMessage) => {
    const note = notes[m.id];
    const words = note ? WORDS[note] : '';
    const draft = drafts[m.id] ?? '';
    const name = m.name || '(no name)';
    return (
      <li key={m.id} id={`mail-card-${m.id}`} className="admin-card">
        <div className="admin-card__top">
          <span className="admin-card__av" aria-hidden="true">
            {initials(m.name ?? '')}
          </span>
          <div>
            <h3>{KINDS[m.kind] ?? m.kind}</h3>
            <p className="admin-card__meta">
              {name} · <time dateTime={m.created_at}>{dayText(m.created_at)}</time>
            </p>
          </div>
        </div>
        <p className="admin-message__words" dir="auto">
          {m.body}
        </p>
        <p className="admin-message__sent">
          {[
            m.place && `Place: ${m.place}`,
            m.version && `Version ${m.version}`,
            m.user_agent && browserOf(m.user_agent),
            m.screen && `Window ${m.screen}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {m.closed_at ? (
          m.answer ? (
            <>
              <p className="admin-message__label">Your answer</p>
              <p className="admin-message__words" dir="auto">
                {m.answer}
              </p>
            </>
          ) : (
            <p className="admin-message__label">Closed with no answer</p>
          )
        ) : (
          <>
            <div className="tool__field">
              <label htmlFor={`mail-answer-${m.id}`}>Answer (optional)</label>
              <textarea
                id={`mail-answer-${m.id}`}
                dir="auto"
                rows={3}
                maxLength={MAX_ANSWER}
                value={draft}
                readOnly={busy(note)}
                aria-describedby={`mail-hint-${m.id}`}
                onChange={(e) => onDraft?.(m.id, e.target.value)}
              />
            </div>
            <p id={`mail-hint-${m.id}`} className="tool__count">
              The player reads this in Settings. {draft.length} of {MAX_ANSWER} characters.
            </p>
          </>
        )}
        {/* Always there, so a screen reader hears it fill. */}
        <p role="status" className="admin-card__answer">
          {words}
        </p>
        <SignInAgain after={words} />
        <div className="admin-card__btns">
          {/* A delete under way keeps its question, though another card asks meanwhile. */}
          {asking === m.id || note === 'deleting' ? (
            <>
              <span id={`mail-warn-${m.id}`} role="status" className="admin-card__ask">
                Delete this message? The player loses it too. A copy stays in the locked weekly
                backup for up to 90 days.
              </span>
              <button
                id={`mail-yes-${m.id}`}
                type="button"
                className="admin__tab"
                // Focus lands here as the warning appears: a screen reader may miss it otherwise.
                aria-describedby={`mail-warn-${m.id}`}
                // Not `disabled`: that would drop the keyboard's place while it waits.
                aria-disabled={busy(note) || undefined}
                onClick={() => onDelete?.(m.id)}
              >
                {note === 'deleting' ? 'Deleting…' : 'Yes, delete'}
              </button>
              <button
                type="button"
                className="admin__tab"
                aria-disabled={note === 'deleting' || undefined}
                onClick={() => onAsk?.(null, m.id)}
              >
                Keep
              </button>
            </>
          ) : (
            <>
              {!m.closed_at && (
                <button
                  type="button"
                  className="admin__tab admin__tab--primary"
                  aria-label={note === 'closing' ? undefined : `Close message from ${name}`}
                  aria-disabled={busy(note) || undefined}
                  onClick={() => onClose?.(m.id)}
                >
                  {note === 'closing' ? 'Closing…' : 'Close'}
                </button>
              )}
              <button
                id={`mail-delete-${m.id}`}
                type="button"
                className="admin__tab"
                aria-label={`Delete message from ${name}`}
                aria-disabled={busy(note) || undefined}
                onClick={() => onAsk?.(m.id)}
              >
                Delete
              </button>
            </>
          )}
        </div>
      </li>
    );
  };
  return (
    <>
      <h2 id="mail-heading" tabIndex={-1}>
        Messages: {open.length} open
      </h2>
      <p role="status">{said}</p>
      {open.length === 0 ? (
        <p>{done.length ? 'No open messages.' : 'No messages yet.'}</p>
      ) : (
        <ul className="admin-cards">{open.map(card)}</ul>
      )}
      {done.length > 0 && (
        <button
          id="mail-fold"
          type="button"
          className="admin__tab admin-fold"
          aria-expanded={closed}
          // Safari may give a tapped button no focus, and admin.css holds the page by it.
          onClick={(e) => {
            e.currentTarget.focus();
            onFold?.();
          }}
        >
          {closed ? 'Hide closed' : `Show closed (${done.length})`}
        </button>
      )}
      {closed && done.length > 0 && <ul className="admin-cards">{done.map(card)}</ul>}
    </>
  );
}

export function Messages({
  client = supabase,
  onCount,
  again = 0,
  round = 0,
}: {
  /** Moving, it reads again under what is shown: no loading, and a failure changes nothing. */
  round?: number;
  /** Moving, it asks for the list again: only for one that failed. */
  again?: number;
  client?: Pick<Db, 'rpc'> | null;
  /** Told how many are open each time the list is known, or 'error' when it failed. */
  onCount?: (n: number | 'error') => void;
}) {
  const [rows, setRows] = useState<PlayerMessage[] | null | 'error'>(null);
  const [drafts, setDrafts] = useState<Partial<Record<string, string>>>({});
  const [notes, setNotes] = useState<Partial<Record<string, Note>>>({});
  const [said, setSaid] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  /** Calls that changed the list: a read begun before one is out of date. */
  const edits = useRef(0);
  /** Messages with a call on its way: state is too late to stop a double tap. */
  const sending = useRef(new Set<string>());
  // What to focus once the view has drawn, so focus doesn't fall to <body>.
  const [focus, setFocus] = useState<{ id: string } | null>(null);
  const [tries, setTries] = useState(0);
  const [asked, setAsked] = useState(again);
  if (asked !== again) {
    setAsked(again);
    setRows(null);
    setTries((n) => n + 1);
  }
  useEffect(() => {
    if (!client) return;
    let live = true;
    loadMessages(client).then(
      (r) => live && setRows(r),
      (e: unknown) => {
        console.warn('messages: load', e);
        if (live) setRows('error');
      },
    );
    return () => {
      live = false;
    };
  }, [client, tries]);
  useEffect(() => {
    if (!client || !round) return;
    let live = true;
    const at = edits.current;
    loadMessages(client).then(
      (fresh) => {
        if (!live || edits.current !== at) return;
        setRows(fresh);
        // Closed after all: “It may have gone through” has its answer.
        setNotes((old) =>
          Object.fromEntries(
            Object.entries(old).filter(([id]) => !fresh.some((m) => m.id === id && m.closed_at)),
          ),
        );
      },
      (e: unknown) => console.warn('messages: reading them again', e),
    );
    return () => {
      live = false;
    };
  }, [client, round]);
  useEffect(() => {
    if (Array.isArray(rows)) onCount?.(rows.filter((m) => !m.closed_at).length);
    else if (rows === 'error') onCount?.('error');
  }, [rows, onCount]);
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(focus.id);
    el?.focus();
    // With big text a button already partly in view is not scrolled to by focus alone.
    el?.scrollIntoView({ block: 'nearest' });
  }, [focus]);
  useDraft(
    'message',
    Array.isArray(rows) && rows.some((m) => !m.closed_at && !!drafts[m.id]?.trim()),
  );

  /** Whether focus is inside this card, which may be about to go. */
  const onCard = (id: string) =>
    !!document.getElementById(`mail-card-${id}`)?.contains(document.activeElement);
  const note = (id: string, n?: Note) => setNotes((old) => ({ ...old, [id]: n }));
  const run = (
    id: string,
    doing: 'closing' | 'deleting',
    call: (c: Pick<Db, 'rpc'>) => Promise<void>,
    done: (old: PlayerMessage[]) => PlayerMessage[],
    words: string,
  ) => {
    if (!client || sending.current.has(id)) return;
    sending.current.add(id);
    note(id, doing);
    setSaid('');
    const leave = (change: typeof done, say: string) => {
      if (onCard(id)) setFocus({ id: 'mail-heading' });
      edits.current++;
      setRows((old) => (Array.isArray(old) ? change(old) : old));
      setAsking((a) => (a === id ? null : a));
      note(id);
      setSaid(say);
    };
    call(client)
      .then(() => leave(done, words))
      .catch((e: unknown) => {
        console.warn(`messages: ${doing}`, e);
        const message = e instanceof Error ? e.message : '';
        if (message.includes('no such message'))
          return leave(
            (old) => old.filter((m) => m.id !== id),
            'That message was already deleted.',
          );
        const why = trouble(message);
        note(id, why === 'signedOut' ? 'out' : why === 'noAnswer' ? 'silent' : 'failed');
        if (doing !== 'deleting') return;
        if (onCard(id)) setFocus({ id: `mail-delete-${id}` });
        setAsking((a) => (a === id ? null : a));
      })
      .finally(() => sending.current.delete(id));
  };
  const close = (id: string) => {
    const answer = drafts[id]?.trim() ?? '';
    run(
      id,
      'closing',
      (c) => closeMessage(c, id, answer),
      (old) =>
        old.map((m) =>
          m.id === id ? { ...m, closed_at: new Date().toISOString(), answer: answer || null } : m,
        ),
      'Message closed.',
    );
  };
  const remove = (id: string) =>
    run(
      id,
      'deleting',
      (c) => deleteMessage(c, id),
      (old) => old.filter((m) => m.id !== id),
      'Message deleted.',
    );
  const ask = (id: string | null, back?: string) => {
    // Under way: “Keep” would claim what it can’t do, and a question would take the button’s place.
    if (sending.current.has(id ?? back ?? '')) return;
    setAsking(id);
    if (id) setFocus({ id: `mail-yes-${id}` });
    else if (back) setFocus({ id: `mail-delete-${back}` });
  };
  return (
    <MessagesView
      rows={client ? rows : 'error'}
      drafts={drafts}
      notes={notes}
      said={said}
      asking={asking}
      closed={closed}
      onDraft={(id, text) => setDrafts((old) => ({ ...old, [id]: text }))}
      onClose={close}
      onAsk={ask}
      onDelete={remove}
      onFold={() => setClosed(!closed)}
      onRetry={
        client
          ? () => {
              setRows(null);
              setTries((n) => n + 1);
            }
          : undefined
      }
    />
  );
}
