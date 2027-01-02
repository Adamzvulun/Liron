// The gramophone’s panel (#1959), for a `PanelDialog`: the songs you have learned.
import { useEffect, useRef, useState } from 'react';
import type { Db } from '../../../core/auth/db.ts';
import { supabase } from '../../../core/auth/supabase.ts';
import { onHidden } from '../../../core/home/round.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { Panel } from '../../../core/ui/Panel.tsx';
import { useTries } from '../../../core/ui/retry.ts';
import { moveFocus } from '../../../core/ui/screenFocus.ts';
import { Cant } from './Cant.tsx';
import { loadShelf, noSongs, playSong, type Shelf, type Trouble } from './gramophone.ts';
import './song.css';

function Video({ video, again }: { video: string; again: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  useEffect(() => playSong(host.current as HTMLDivElement, video, setTrouble), [video]);
  return (
    <>
      <div className="song__video" ref={host} hidden={trouble === 'lost'} />
      {trouble === 'cant' && (
        <p role="alert">
          <Cant video={video} />
        </p>
      )}
      {(trouble === 'lost' || trouble === 'broken') && (
        <FailedCard className="" retry={{ tries: 0, again }}>
          {trouble === 'lost' ? 'The video couldn’t load.' : 'The video couldn’t play.'}
        </FailedCard>
      )}
    </>
  );
}

export function SongList({
  shelf,
  playing,
  choose,
}: {
  shelf: Shelf;
  playing: string | null;
  choose: (video: string, button: HTMLButtonElement) => void;
}) {
  if (!shelf.songs.length) return <p>{noSongs(shelf.open)}</p>;
  return (
    <ul className="gramophone__songs">
      {shelf.songs.map((s) => (
        <li key={s.video}>
          <Button
            kind="plain"
            aria-current={s.video === playing || undefined}
            onClick={(e) => choose(s.video, e.currentTarget)}
          >
            {s.title}
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function Gramophone({ api, db = supabase }: { api: SubjectApi; db?: Db | null }) {
  const [shelf, setShelf] = useState<Shelf | 'failed' | null>(null);
  // `turn` mounts the player afresh for “Try again”.
  const [song, setSong] = useState<{ video: string; turn: number } | null>(null);
  const [said, setSaid] = useState('');
  const { key, tries, again, worked } = useTries();
  const chosen = useRef<HTMLButtonElement | null>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!db) return;
    let live = true;
    loadShelf(db, api).then(
      (s) => {
        if (!live) return;
        setShelf(s);
        worked();
      },
      (e: unknown) => {
        console.warn('Couldn’t open the songs', e);
        if (live) setShelf('failed');
      },
    );
    return () => {
      live = false;
    };
  }, [api, db, key, worked]);

  const stop = () => {
    setSong(null);
    setSaid('Stopped.');
  };
  useEffect(() => onHidden(() => setSong(null)), []);

  return (
    <Panel title="Gramophone" className="gramophone">
      <div ref={top}>
        {song && (
          <>
            <Video
              key={`${song.video} ${song.turn}`}
              video={song.video}
              again={() => {
                moveFocus(chosen.current);
                setSong({ ...song, turn: song.turn + 1 });
              }}
            />
            <Button
              onClick={() => {
                moveFocus(chosen.current);
                stop();
              }}
            >
              Stop
            </Button>
          </>
        )}
      </div>
      {typeof shelf === 'object' && !!shelf?.songs.length && (
        <p className="song__small">Said openly: a song plays in YouTube’s own player.</p>
      )}
      <p role="status" className="visually-hidden">
        {said}
      </p>
      {shelf === 'failed' || !db ? (
        <FailedCard
          className=""
          retry={{
            tries,
            again: () => {
              moveFocus(top.current?.closest('[role="dialog"]')?.querySelector('h2') ?? null);
              setShelf(null);
              again();
            },
          }}
        >
          Your songs couldn’t be opened.
        </FailedCard>
      ) : !shelf ? (
        <p role="status">Opening your songs…</p>
      ) : (
        <SongList
          shelf={shelf}
          playing={song?.video ?? null}
          choose={(video, button) => {
            chosen.current = button;
            if (video === song?.video) return;
            setSong({ video, turn: 0 });
            setSaid(`Chosen: ${button.textContent}`);
          }}
        />
      )}
    </Panel>
  );
}
