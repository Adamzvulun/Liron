import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BackLink } from '../ui/BackLink.tsx';
import { Panel } from '../ui/Panel.tsx';
import type { Player } from '../player/player.ts';
import { useTitle } from '../useTitle.ts';
import { onScreen } from '../messages/lastPlace.ts';
import { MessageIcon } from '../messages/MessageIcon.tsx';
import { lastHad, NEWS, newsId, since } from './releases.ts';
import '../player/settings.css';
import './whats-new.css';

/** What has come since the release the player last had (#1600), then what is planned (#1511). */
export function WhatsNew({ player }: { player: Player }) {
  const state = useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot);
  // The ids in `guide_seen`; undefined until the profile is read. A name or look saved before
  // that leaves a stand-in profile, with no wallet or with the load’s error: not a new player.
  const seen = state.wallet && !state.error ? state.profile?.guideSeen : undefined;
  const mark = player.markGuideSeen;
  // A new screen takes focus, as Settings does; the row that opened it is gone.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  useTitle('What’s new');
  useEffect(() => onScreen('What’s new'), []);
  // Fixed when the profile is first known, so marking doesn’t shrink the list on this visit.
  const [first, setFirst] = useState(seen);
  if (!first && seen) setFirst(seen);
  useEffect(() => {
    const newest = NEWS.releases[0];
    if (first && newest) mark([newsId(newest.version)]);
  }, [first, mark]);
  return (
    <main className="place-screen whats-new-screen" data-ground="wood">
      <BackLink href="/">← Back to the square</BackLink>
      <MessageIcon />
      <Panel title="What’s new" as="h1" titleRef={title} className="settings whats-new">
        {since(NEWS.releases, first && lastHad(first)).map(({ minor, releases }) => (
          <section key={minor} className="settings__group">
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
        ))}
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
