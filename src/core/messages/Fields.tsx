// The fields Settings' row and the form over a screen share (#1555); one draft behind them
// (draft.ts).
import { useId } from 'react';
import '../ui/panel.css';
import { MAX_WORDS, type Kind } from './api.ts';
import { editDraft } from './draft.ts';
import './messages.css';

export function Fields({ kind, words }: { kind: Kind; words: string }) {
  const id = useId();
  return (
    <>
      <label className="settings__field">
        What is it?
        <select
          className="panel__input"
          value={kind}
          onChange={(e) => editDraft({ kind: e.target.value as Kind })}
        >
          <option value="bug">Something is broken</option>
          <option value="idea">An idea or a fix</option>
          <option value="other">A complaint or something else</option>
        </select>
      </label>
      <label className="settings__field">
        Your message
        <textarea
          className="panel__input report__box"
          dir="auto"
          rows={5}
          maxLength={MAX_WORDS}
          aria-describedby={`${id}-hint ${id}-count`}
          value={words}
          onChange={(e) => editDraft({ words: e.target.value })}
        />
      </label>
      <span id={`${id}-count`} className="panel__note report__count">
        {words.length.toLocaleString('en-US')} / {MAX_WORDS.toLocaleString('en-US')}
      </span>
      <p id={`${id}-hint`} className="panel__note">
        Please leave out passwords and other people’s private details.
      </p>
    </>
  );
}
