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

/** The newest X.Y, and every release of it: an X.Y.0 stays under its fixes. */
export function latest(releases: readonly Release[]) {
  const minor = minorOf(releases[0]?.version ?? '');
  return { minor, releases: releases.filter((r) => minorOf(r.version) === minor) };
}
