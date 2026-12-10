// Packs Tarab's songs for the by-ear lyrics hint (ADR 0063): fetches the six dialect files at a
// pinned revision, groups verses by song, gzips one JSON file and uploads it to the private
// `tarab` bucket. Tarab: https://huggingface.co/datasets/drelhaj/Tarab (CC BY 4.0).
//
//   node scripts/tarab/pack.ts --dry-run                     # build and check only
//   node scripts/tarab/pack.ts out.json.gz                   # build and write a copy
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… node scripts/tarab/pack.ts   # build and upload
import { createClient } from '@supabase/supabase-js';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

export const REVISION = '7a7792a';
export const FILES = ['Egyptian', 'Gulf', 'Iraqi', 'Levantine', 'Meghribi', 'Sudanese'].map(
  (d) => `tarab_by_dialect/tarab_${d}.csv`,
);
const BUCKET = 'tarab';
const OBJECT = 'songs.json.gz';
/** The bucket's own limit; the file is about 10 MB. */
const MAX_BYTES = 20 * 1024 * 1024;

export type Song = { a: string; t: string; v: string[] };

/** RFC 4180: quoted fields hold commas, newlines and doubled quotes. Returns the rows. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (quoted) throw new Error('The CSV ends inside a quoted field');
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** One file's rows to songs: grouped by art_id, verses in verse_order. Rows without text are dropped. */
export function toSongs(rows: string[][]): Song[] {
  const [head, ...body] = rows;
  const col = (name: string) => {
    const i = head?.indexOf(name) ?? -1;
    if (i < 0) throw new Error(`The CSV has no ${name} column`);
    return i;
  };
  const [id, artist, title, order, lyrics] = [
    'art_id',
    'artist_name',
    'art_title',
    'verse_order',
    'verse_lyrics',
  ].map(col);
  const songs = new Map<string, { a: string; t: string; v: [number, string][] }>();
  for (const r of body) {
    if (r.length === 1 && r[0] === '') continue; // a blank line
    const verse = r[lyrics]?.trim();
    if (!verse) continue;
    let s = songs.get(r[id]);
    if (!s) songs.set(r[id], (s = { a: r[artist], t: r[title], v: [] }));
    s.v.push([Number(r[order]), verse]);
  }
  return [...songs.values()].map((s) => ({
    a: s.a,
    t: s.t,
    v: s.v.sort((x, y) => x[0] - y[0]).map(([, verse]) => verse),
  }));
}

async function fetchText(file: string): Promise<string> {
  const url = `https://huggingface.co/datasets/drelhaj/Tarab/resolve/${REVISION}/${file}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${file}: ${res.status} ${res.statusText}`);
  return res.text();
}

export async function build(): Promise<Buffer> {
  const songs: Song[] = [];
  for (const file of FILES) {
    const found = toSongs(parseCsv(await fetchText(file)));
    console.log(`${file}: ${found.length} songs`);
    for (const s of found) songs.push(s);
  }
  if (songs.length < 30000) throw new Error(`Only ${songs.length} songs: a file came back short`);
  const gz = gzipSync(JSON.stringify(songs), { level: 9 });
  if (gz.length > MAX_BYTES) throw new Error(`${gz.length} bytes is over the bucket's limit`);
  console.log(`${songs.length} songs, ${(gz.length / 1024 / 1024).toFixed(1)} MB gzipped.`);
  return gz;
}

if (import.meta.main) {
  const dry = process.argv.includes('--dry-run');
  const out = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const gz = await build();
  if (out) writeFileSync(out, gz);
  if (!dry) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY.');
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    // The bucket comes from a migration that the same push may still be applying ("DB migrate"),
    // and only Adam can re-run a workflow: wait for it, up to 10 minutes.
    for (let i = 0; ; i++) {
      const { error } = await db.storage
        .from(BUCKET)
        .upload(OBJECT, gz, { contentType: 'application/gzip', upsert: true });
      if (!error) break;
      if (i >= 20 || !/not.?found/i.test(error.message))
        throw new Error(`Uploading ${OBJECT}: ${error.message}`);
      console.log(`The ${BUCKET} bucket isn't there yet; trying again in 30 s.`);
      await new Promise((r) => setTimeout(r, 30_000));
    }
    console.log(`Uploaded ${BUCKET}/${OBJECT}.`);
  }
}
