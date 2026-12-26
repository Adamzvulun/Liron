import { useEffect, useRef } from 'react';
import { BackLink } from '../ui/BackLink.tsx';
import { Panel } from '../ui/Panel.tsx';
import { useTitle } from '../useTitle.ts';
import { latest, NEWS } from './releases.ts';
import { onScreen } from '../messages/lastPlace.ts';
import { MessageIcon } from '../messages/MessageIcon.tsx';
import '../player/settings.css';
import './whats-new.css';

/** What the latest release brought, then what is planned (#1511). */
export function WhatsNew() {
  // A new screen takes focus, as Settings does; the row that opened it is gone.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  useTitle('What’s new');
  useEffect(() => onScreen('What’s new'), []);
  const { minor, releases } = latest(NEWS.releases);
  return (
    <main className="place-screen whats-new-screen" data-ground="wood">
      <BackLink href="/">← Back to the square</BackLink>
      <MessageIcon />
      <Panel title="What’s new" as="h1" titleRef={title} className="settings whats-new">
        <section className="settings__group">
          <h2 className="settings__heading">New in {minor}</h2>
          {releases.map((release) =>
            release.groups.map((group) => (
              <div key={`${release.version} ${group.title}`}>
                <h3>{group.title}</h3>
                <List lines={group.lines} />
              </div>
            )),
          )}
        </section>
        <section className="settings__group">
          <h2 className="settings__heading">What’s planned</h2>
          <p>These are plans, not promises. They may change, and so may their order.</p>
          <List lines={NEWS.planned} />
        </section>
      </Panel>
    </main>
  );
}

const List = ({ lines }: { lines: readonly string[] }) => (
  <ul>
    {lines.map((line) => (
      <li key={line}>{line}</li>
    ))}
  </ul>
);
