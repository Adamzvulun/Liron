import type { Db } from '../auth/db.ts';
import { loadAgain } from '../loadAgain.ts';
import type { Item, Lesson } from './schema.ts';

const PAGE = 1000; // PostgREST's default page size on Supabase

/** The row checks come with a hall’s first pack, not with the first load: they bring zod (#1611). */
export const loadSchema = loadAgain(() => import('./schema.ts'));

/**
 * Reads copyrighted content (ADR 0023) for a signed-in user: the items and lessons from one
 * source. Row-level security returns nothing to logged-out visitors.
 */
export async function loadPrivatePack(
  client: Pick<Db, 'from'>,
  subject: string,
  source: string,
): Promise<{ items: Item[]; lessons: Lesson[] }> {
  // Asked for side by side, so a hall doesn’t wait for one and then the other.
  const [{ Item, Lesson }, rows] = await Promise.all([
    loadSchema(),
    readRows(client, subject, source),
  ]);
  return {
    items: rows.items.map((r) =>
      Item.parse({
        id: r.item_id,
        subject,
        type: r.type,
        data: r.data,
        media: r.media,
        tags: r.tags,
      }),
    ),
    lessons: rows.lessons.map((r) =>
      Lesson.parse({
        id: r.lesson_id,
        subject,
        title: r.title,
        order: r.position,
        items: r.items,
        tags: r.tags,
      }),
    ),
  };
}

/** Every row of one source, as the database gives them: unchecked. */
async function readRows(client: Pick<Db, 'from'>, subject: string, source: string) {
  const readItems = async (from: number) => {
    const { data, error } = await client
      .from('content_items')
      .select('item_id, type, data, media, tags')
      .eq('subject_id', subject)
      .eq('source', source)
      .order('item_id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Couldn't load ${source}: ${error.message}`);
    return data ?? [];
  };
  // Lessons page too: PostgREST stops at 1,000 rows (review, 2026-11-19).
  const readLessons = async (from: number) => {
    const { data, error } = await client
      .from('content_lessons')
      .select('lesson_id, title, position, items, tags')
      .eq('subject_id', subject)
      .eq('source', source)
      .order('position')
      .order('lesson_id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Couldn't load ${source} lessons: ${error.message}`);
    return data ?? [];
  };
  return { items: await everyPage(readItems), lessons: await everyPage(readLessons) };
}

async function everyPage<T>(page: (from: number) => Promise<T[]>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const data = await page(from);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

/**
 * A pack's version, in two small requests (#124): how many items and lessons it has, and when
 * each last changed. Any upload that adds, removes or changes a row changes it.
 */
export async function privatePackVersion(
  client: Pick<Db, 'from'>,
  subject: string,
  source: string,
): Promise<string> {
  const latest = async (table: 'content_items' | 'content_lessons'): Promise<string> => {
    const { data, count, error } = await client
      .from(table)
      .select('updated_at', { count: 'exact' })
      .eq('subject_id', subject)
      .eq('source', source)
      .order('updated_at', { ascending: false })
      .limit(1);
    if (error) throw new Error(`Couldn't check ${source}: ${error.message}`);
    const at = (data?.[0] as { updated_at?: string } | undefined)?.updated_at;
    if (count === null || !at) throw new Error(`No version for ${source}`);
    return `${count}@${at}`;
  };
  const [items, lessons] = await Promise.all([
    latest('content_items'),
    latest('content_lessons').catch(() => '0'),
  ]);
  return `${items};${lessons}`;
}

/** How long a signed media link lives (security review L1: short, since a link is a bearer pass). */
export const MEDIA_LINK_SECONDS = 600;

/** A short-lived link to a private audio file, for an <audio> element. */
export async function privateMediaUrl(client: Db, path: string): Promise<string> {
  const files = await client.files();
  const { data, error } = await files
    .from('private-media')
    .createSignedUrl(path, MEDIA_LINK_SECONDS);
  if (error || !data) throw new Error(`Couldn't open ${path}: ${error?.message ?? 'no link'}`);
  return data.signedUrl;
}

/** Short-lived links to several private audio files in one request (#124). */
export async function privateMediaUrls(
  client: Db,
  paths: readonly string[],
): Promise<Map<string, string>> {
  const files = await client.files();
  const { data, error } = await files
    .from('private-media')
    .createSignedUrls([...paths], MEDIA_LINK_SECONDS);
  if (error || !data) throw new Error(`Couldn't open recordings: ${error?.message ?? 'no links'}`);
  return new Map(
    data.flatMap((d) => (d.path && d.signedUrl && !d.error ? [[d.path, d.signedUrl]] : [])),
  );
}

/** Where a subject's private content comes from: Supabase in the app, a fake in tests. */
export interface ContentSource {
  pack(subject: string, source: string): Promise<{ items: Item[]; lessons: Lesson[] }>;
  mediaUrl(path: string): Promise<string>;
  /** Several links in one request; a source without it is asked one path at a time. */
  mediaUrls?(paths: readonly string[]): Promise<Map<string, string>>;
}

/** Private content from Supabase, for the signed-in user (ADR 0011, ADR 0023). */
export function supabaseContent(client: Db): ContentSource {
  return {
    pack: (subject, source) => loadPrivatePack(client, subject, source),
    mediaUrl: (path) => privateMediaUrl(client, path),
    mediaUrls: (paths) => privateMediaUrls(client, paths),
  };
}
