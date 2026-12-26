// The speech bubble at the top right of every signed-in screen (#1555, docs/design/message-icon).
import { Button } from '../ui/Button.tsx';
import { setMessageOpen } from './open.ts';
import './messages.css';

export function MessageIcon({ className }: { className?: string }) {
  return (
    <Button
      kind="plain"
      className={className ? `message-icon ${className}` : 'message-icon'}
      aria-label="Report a problem or send an idea"
      aria-haspopup="dialog"
      onClick={(e) => {
        // Safari leaves a clicked button unfocused: the form gives the focus back to it.
        e.currentTarget.focus({ preventScroll: true });
        setMessageOpen(true);
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#f6e7c4"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 4h16v12h-8.5L7 20.5V16H4zM8 8.3h8M8 11.9h5" />
      </svg>
    </Button>
  );
}
