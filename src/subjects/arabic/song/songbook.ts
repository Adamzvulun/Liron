// The player’s own songbook, as the singer’s corner and the house’s gramophone read it.
import type { Db } from '../../../core/auth/db.ts';
import type { SongLine } from './api.ts';

export interface Entry {
  video: string;
  title: string;
  state: string;
  lines: SongLine[];
}

/** The songs this player opened, latest first, at most 20. Only reads. */
export async function readSongbook(db: Pick<Db, 'from'>): Promise<Entry[]> {
  const mine = await db
    .from('songbook')
    .select('video_id,opened_at')
    .order('opened_at', { ascending: false })
    .limit(20);
  if (mine.error) throw mine.error;
  const ids = (mine.data as { video_id: string }[]).map((r) => r.video_id);
  const songs = ids.length
    ? await db.from('songs').select('video_id,title,state,lines').in('video_id', ids)
    : { data: [], error: null };
  if (songs.error) throw songs.error;
  const by = new Map((songs.data as { video_id: string }[]).map((s) => [s.video_id, s]));
  return ids.flatMap((id) => {
    const s = by.get(id) as (Entry & { video_id: string }) | undefined;
    return s ? [{ video: id, title: s.title, state: s.state, lines: s.lines }] : [];
  });
}
