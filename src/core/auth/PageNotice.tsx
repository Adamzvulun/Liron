import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '../ui/Button.tsx';
import { forgetLinkError, linkError } from './linkError.ts';
import { lostRound, watchLost } from './pageAccount.ts';
import './pageNotice.css';

// What the whole signed-in page has to say, wherever the player is (#1146).

export function PageNotice() {
  const lost = useSyncExternalStore(watchLost, lostRound);
  const [link, setLink] = useState(linkError);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const { hash, pathname, search } = window.location;
    if (new URLSearchParams(hash.slice(1)).has('error'))
      window.history.replaceState(null, '', pathname + search);
  }, []);
  const text = lost
    ? `This device switched to another account, so this ${lost === 'morse' ? 'run' : 'session'} wasn’t saved. Reload the page to go on.`
    : link;
  useEffect(() => {
    if (text) box.current?.scrollIntoView({ block: 'nearest' });
  }, [text]);
  if (!text) return null;
  return (
    <div
      className={`page-notice announce wood-board${lost ? ' page-notice--lost' : ''}`}
      role="alert"
      ref={box}
    >
      <p className="announce__text">{text}</p>
      {!lost && (
        <Button
          kind="plain"
          onClick={() => {
            forgetLinkError();
            setLink('');
            document.querySelector<HTMLElement>('h1[tabindex], a[href]')?.focus();
          }}
        >
          Got it
        </Button>
      )}
    </div>
  );
}
