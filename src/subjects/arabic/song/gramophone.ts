// What the house’s gramophone does (#1959): which songs, and one video in YouTube’s own player.
// It only reads: no progress, no song function, no `opened_at`.
import type { SubjectApi } from '../../../core/subject.ts';
import { parseProgress, SONG_CHAPTER, songOpen } from '../progress.ts';
import { readSongbook } from './songbook.ts';
import { holdVideo, loadYouTube, setVoices, YT_HOST, type YtPlayer } from './youtube.ts';

export interface Shelf {
  /** The songs learned: the songbook’s songs that are written down. */
  songs: { video: string; title: string }[];
  /** With no song: has the player reached the singer’s corner? */
  open: boolean;
}

export async function loadShelf(
  db: Parameters<typeof readSongbook>[0],
  api: Pick<SubjectApi, 'peek'>,
): Promise<Shelf> {
  const songs = (await readSongbook(db)).flatMap((s) =>
    s.state === 'ready' ? [{ video: s.video, title: s.title }] : [],
  );
  return { songs, open: songs.length > 0 || songOpen(parseProgress(await api.peek())) };
}

export function noSongs(open: boolean): string {
  return open
    ? 'No songs yet. Paste a link in the singer’s corner at the Caravanserai to learn one.'
    : `No songs yet. Songs are learned in the singer’s corner at the Caravanserai, which opens after chapter ${SONG_CHAPTER} of the Long Road In.`;
}

/** Why a video isn’t playing: it didn’t load, YouTube won’t play it here, or it failed. */
export type Trouble = 'lost' | 'cant' | 'broken';

/** Plays a video in a player made inside `host`. Returns what stops it and takes it away. */
export function playSong(
  host: HTMLElement,
  video: string,
  trouble: (why: Trouble) => void,
): () => void {
  let stopped = false;
  let player: YtPlayer | undefined;
  const hold = holdVideo();
  // YouTube puts its frame in place of the element it is given, so it isn’t one React draws.
  const el = host.ownerDocument.createElement('div');
  host.append(el);
  loadYouTube().then(
    (yt) => {
      if (stopped) return;
      const p = new yt.Player(el, {
        videoId: video,
        host: YT_HOST,
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: () => {
            if (stopped) return;
            hold.ready(p);
            setVoices(p);
            p.playVideo();
          },
          onStateChange: hold.changed,
          onError: (e) => {
            if (!stopped) trouble(e.data === 101 || e.data === 150 ? 'cant' : 'broken');
          },
        },
      });
      player = p;
    },
    (e: unknown) => {
      console.warn('Couldn’t load the player', e);
      if (!stopped) trouble('lost');
    },
  );
  return () => {
    stopped = true;
    hold.off();
    player?.destroy();
    host.replaceChildren();
  };
}
