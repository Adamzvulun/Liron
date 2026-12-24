import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { useDialogFocus } from '../player/useDialogFocus.ts';
import { Button } from './Button.tsx';
import './panel.css';

/** The one panel (#995, docs/design/scale.md): a dark wood board with its title in cream. */
export function Panel({
  title,
  as: Title = 'h2',
  aside,
  titleRef,
  className,
  children,
}: {
  title: ReactNode;
  /** `h1` where the panel is the whole page. */
  as?: 'h1' | 'h2' | 'h3';
  /** Shown across from the title, e.g. your gold. */
  aside?: ReactNode;
  /** For a page of its own, whose title takes the focus when it opens. */
  titleRef?: Ref<HTMLHeadingElement>;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={`panel wood-board${className ? ` ${className}` : ''}`} aria-labelledby={id}>
      <div className="panel__head">
        <Title id={id} className="panel__title" ref={titleRef} tabIndex={titleRef ? -1 : undefined}>
          {title}
        </Title>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * A panel that opens over the page as a dialog, with one button to go on. Focus goes to that
 * button and back again (`useDialogFocus`); Escape closes it.
 */
export function DialogPanel({
  kicker,
  title,
  go,
  onGo,
  busy = false,
  onClose,
  rays = false,
  settle = false,
  describedBy,
  children,
}: {
  /** The small line above the title. */
  kicker: ReactNode;
  title: ReactNode;
  /** The button's words. */
  go: ReactNode;
  /** What the button does, if it isn't only closing. */
  onGo?: () => void;
  /** Waiting for an answer: the button and Escape do nothing. */
  busy?: boolean;
  onClose: () => void;
  /** Light turning behind the board, for a celebration. */
  rays?: boolean;
  /**
   * For a panel a press opens: a tap or click on the button in its first moment does nothing, so the
   * second of a double tap doesn't shut it. Escape works at once; Enter and Space press nothing in
   * any dialog’s first moment (`useDialogFocus`).
   */
  settle?: boolean;
  /** The id of the words a screen reader reads out as it opens. */
  describedBy?: string;
  children?: ReactNode;
}) {
  const id = useId();
  const button = useDialogFocus();
  const [opened] = useState(() => performance.now());
  const board = useRef<HTMLDivElement>(null);
  // Focusing the button scrolls a long panel down to it; after that (so this effect comes second),
  // back to the top. The button stays in sight there (panel.css).
  useEffect(() => {
    if (board.current) board.current.scrollTop = 0;
  }, []);
  return (
    <div
      className="dialog"
      role="presentation"
      // So a click beside the button keeps focus in here, where Escape is heard.
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) onClose();
      }}
    >
      {rays && <div className="dialog__rays" aria-hidden="true" />}
      <div
        ref={board}
        className="dialog__board wood-board"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        aria-describedby={describedBy}
      >
        <p className="dialog__kicker">{kicker}</p>
        <h2 id={id} className="dialog__title">
          {title}
        </h2>
        {children}
        {/* Stays in sight under a long text, so the panel opens at its top with the focus here. */}
        <div className="dialog__foot">
          <Button
            ref={button}
            className="dialog__go"
            busy={busy}
            onClick={(e) => {
              if (settle && e.detail > 0 && e.timeStamp - opened < 400) return;
              (onGo ?? onClose)();
            }}
          >
            {go}
          </Button>
        </div>
      </div>
    </div>
  );
}
