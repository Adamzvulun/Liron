// The words of What’s new (content/core/news.json): content, not code. Each release's notes hold
// the same lines under “In short” (tests/version.test.ts).
import * as z from 'zod/mini';
import pack from '../../../content/core/news.json' with { type: 'json' };

const Words = z.string().check(z.minLength(1));
const Release = z.object({
  version: z.string().check(z.regex(/^\d+\.\d+\.\d+$/)),
  groups: z
    .array(z.object({ title: Words, lines: z.array(Words).check(z.minLength(1)) }))
    .check(z.minLength(1)),
});
export type Release = z.infer<typeof Release>;

export const News = z.object({
  /** Newest first. */
  releases: z.array(Release).check(z.minLength(1)),
  planned: z.array(Words).check(z.minLength(1)),
});

export const NEWS = News.parse(pack);

const minorOf = (version: string) => version.slice(0, version.lastIndexOf('.'));

// `numeric`: 2.10 comes after 2.9.
const byNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

/** A release had, among the ids saved in `guide_seen` (#1600): the database takes no dots. */
export const newsId = (version: string) => `news:${version.replaceAll('.', '-')}`;

/**
 * The last release a player had (#1600), by the marks’ numbers: another device may have saved one
 * this app doesn’t know. Undefined for a new player.
 */
export function lastHad(seen: readonly string[]) {
  const marks = seen.flatMap((id) => {
    const at = /^news:(\d+)-(\d+)-(\d+)$/.exec(id);
    return at ? [at.slice(1).join('.')] : [];
  });
  // Welcomed with no mark: here since 2.0.0 at least, the live release before marks began.
  return marks.sort(byNumber).at(-1) ?? (seen.includes('welcome') ? '2.0.0' : undefined);
}

/**
 * Per X.Y, newest first: the newest one whole (an X.Y.0 stays under its fixes), then every older
 * release newer than the last one had.
 */
export function since(releases: readonly Release[], had?: string) {
  const newest = minorOf(releases[0]?.version ?? '');
  const groups: { minor: string; releases: Release[] }[] = [];
  for (const r of releases) {
    const minor = minorOf(r.version);
    if (minor !== newest && !(had && byNumber(r.version, had) > 0)) continue;
    const last = groups.at(-1);
    if (last?.minor === minor) last.releases.push(r);
    else groups.push({ minor, releases: [r] });
  }
  return groups;
}
