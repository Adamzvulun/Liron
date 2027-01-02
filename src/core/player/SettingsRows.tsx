import { useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { Link } from '../Link.tsx';
import { Anyway } from '../ui/Reload.tsx';
import { intoSight } from '../ui/useSaveFirst.ts';

// Settings' rows (#967, ADR 0068): a title, one line under it, and what the row does. The whole
// row is pressed, but only the title is its name; the line under it is read after it, and can
// change (a download's "Saving…"), which it couldn't be heard doing inside a button.

const ICONS = {
  person: 'M12 2.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM4 21q0-8 8-8t8 8z',
  sound: 'M4 9v6h4l5 4V5L8 9zM16.5 9q2.5 3 0 6M19 6q5 6 0 12',
  friends:
    'M8 4a4 4 0 100 8 4 4 0 000-8zM17 6a3 3 0 100 6 3 3 0 000-6zM1 20q0-7 7-7t7 7zM17 14q6 0 6 6h-6',
  help: 'M8 8a4 4 0 118 0c0 3-4 3-4 6M12 19v.1',
  lock: 'M8 11V8a4 4 0 018 0v3',
  stories: 'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1zM12 6v14',
};

/** Rows under a heading of their own. */
export function Group({
  title,
  icon,
  heading,
  children,
}: {
  title: string;
  icon: keyof typeof ICONS;
  /** For a heading a link lands on: it takes the focus. */
  heading?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  return (
    <section className="settings__group">
      <h2 className="settings__heading" ref={heading} {...(heading && { tabIndex: -1 })}>
        <svg
          className={`settings__badge settings__badge--${icon}`}
          viewBox="-6 -6 36 36"
          aria-hidden="true"
        >
          {icon === 'lock' && <path className="settings__lock" d="M5 11h14v10H5z" />}
          <path d={ICONS[icon]} />
        </svg>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** What a row shows besides the part that is pressed: its line, and its mark on the right. */
function Rest({ id, note, mark }: { id: string; note?: ReactNode; mark?: ReactNode }) {
  return (
    <>
      <small id={id} className="settings__note" role="status">
        {note}
      </small>
      {mark}
    </>
  );
}

const Arrow = () => (
  <svg className="settings__arrow" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 5l7 7-7 7" />
  </svg>
);

/** Opens its part in place, under the row. Closing it forgets what was half done in there. */
export function OpenRow({
  title,
  note,
  closedNote,
  onToggle,
  children,
}: {
  title: string;
  note?: ReactNode;
  /** Takes the line's place while the row is closed: news of what was left running in it. */
  closedNote?: string;
  onToggle?: (open: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={`settings__row${open ? ' is-open' : ''}`}>
        <button
          type="button"
          className="settings__press"
          aria-expanded={open}
          aria-controls={`${id}-part`}
          aria-describedby={`${id}-note`}
          onClick={() => {
            setOpen(!open);
            onToggle?.(!open);
          }}
        >
          {title}
        </button>
        <Rest id={`${id}-note`} note={(!open && closedNote) || note} mark={<Arrow />} />
      </div>
      {open && (
        <div id={`${id}-part`} className="settings__part">
          {children}
        </div>
      )}
    </>
  );
}

/** Does one thing at once, or opens a dialog. */
export function ActionRow({
  title,
  note,
  danger = false,
  busy = false,
  disabled = false,
  onClick,
  anyway,
}: {
  title: string;
  note?: ReactNode;
  /** Light red words: it can't be undone. */
  danger?: boolean;
  /** Waiting for an answer: it refuses presses and keeps the keyboard's place. */
  busy?: boolean;
  /** Takes no press for now, and there is no place to keep. */
  disabled?: boolean;
  onClick: () => void;
  /** A second button under the row, while its line warns of what a press would lose. */
  anyway?: { label: string; onPress: () => void };
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const row = (
    <div className="settings__row">
      <button
        ref={button}
        type="button"
        className={`settings__press${danger ? ' settings__press--danger' : ''}`}
        aria-describedby={id}
        {...(busy && { 'aria-busy': true, 'aria-disabled': true })}
        disabled={disabled}
        onClick={busy ? undefined : onClick}
      >
        {title}
      </button>
      <Rest id={id} note={note} mark={<Arrow />} />
    </div>
  );
  return (
    <>
      {row}
      {anyway && (
        <div className="settings__part" ref={intoSight}>
          <Anyway back={button} onPress={anyway.onPress}>
            {anyway.label}
          </Anyway>
        </div>
      )}
    </>
  );
}

/** Leads to another screen. */
export function LinkRow({ title, note, href }: { title: string; note?: ReactNode; href: string }) {
  const id = useId();
  return (
    <div className="settings__row">
      <Link className="settings__press" href={href} aria-describedby={id}>
        {title}
      </Link>
      <Rest id={id} note={note} mark={<Arrow />} />
    </div>
  );
}

/** On or off. */
export function SwitchRow({
  title,
  under,
  note,
  checked,
  busy = false,
  stays = false,
  held = false,
  onChange,
}: {
  title: string;
  /** A line that always stands under the title, above the note; part of the description. */
  under?: string;
  note?: ReactNode;
  checked: boolean;
  /** Saving: it takes no press and keeps the keyboard's place. */
  busy?: boolean;
  /** Can't be changed, and stays in the keyboard's way so its line is heard. */
  stays?: boolean;
  /** Another row is saving: no press until it ends, and it looks so. */
  held?: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="settings__row">
      <label className="settings__press" htmlFor={id}>
        {title}
      </label>
      {under && (
        <small id={`${id}-under`} className="settings__note">
          {under}
        </small>
      )}
      <Rest
        id={`${id}-note`}
        note={note}
        mark={
          <input
            id={id}
            className="settings__switch"
            type="checkbox"
            role="switch"
            aria-describedby={under ? `${id}-under ${id}-note` : `${id}-note`}
            checked={checked}
            {...(busy && { 'aria-busy': true, 'aria-disabled': true })}
            {...(stays && { 'aria-disabled': true })}
            {...(held && { 'aria-disabled': true, 'data-held': true })}
            onChange={(e) => !busy && !stays && !held && onChange(e.target.checked)}
          />
        }
      />
    </div>
  );
}

/** A volume, 0 to 100 in steps of 10. */
export function SliderRow({
  title,
  note,
  value,
  onChange,
  onRelease,
}: {
  title: string;
  note?: ReactNode;
  value: number;
  onChange: (value: number) => void;
  /** Let go, after `onChange` has the new value. */
  onRelease: () => void;
}) {
  const id = useId();
  // Where the slider is before it is let go. A finger that lands on the track moves it at once,
  // even when it is only starting to scroll the page; the browser then cancels the pointer. So
  // nothing is chosen until the browser's `change` (which React folds into every move).
  const [held, setHeld] = useState<number | null>(null);
  const moved = useRef<number | null>(null);
  const move = (to: number | null) => {
    moved.current = to;
    setHeld(to);
  };
  const shown = held ?? value;
  const said = shown ? `${shown}%` : 'Off';
  return (
    <div className="settings__row">
      <label className="settings__name" htmlFor={id}>
        {title}
      </label>
      <span className="settings__value" aria-hidden="true">
        {said}
      </span>
      <input
        id={id}
        className="settings__slider"
        type="range"
        min={0}
        max={100}
        step={10}
        value={shown}
        aria-valuetext={said}
        aria-describedby={`${id}-note`}
        onChange={(e) => move(Number(e.target.value))}
        onPointerCancel={() => move(null)}
        ref={(el) => {
          const letGo = () => {
            if (moved.current === null) return;
            onChange(moved.current);
            move(null);
            onRelease();
          };
          el?.addEventListener('change', letGo);
          return () => el?.removeEventListener('change', letGo);
        }}
      />
      <Rest id={`${id}-note`} note={note} />
    </div>
  );
}

/** Something to know, with nothing to press. */
export function PlainRow({
  title,
  note,
  switchComing = false,
}: {
  title: string;
  note: ReactNode;
  /** A switch will stand here once its answer is read: its room is kept, so nothing moves (#1394). */
  switchComing?: boolean;
}) {
  return (
    <div className="settings__row">
      <strong>{title}</strong>
      <small className="settings__note">{note}</small>
      {switchComing && (
        <span className="settings__switch" aria-hidden="true" style={{ visibility: 'hidden' }} />
      )}
    </div>
  );
}
