import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import news from '../content/core/news.json' with { type: 'json' };

// The release steps (DEPLOY.md, Releasing, step 3): package.json carries the version whose notes are the
// newest in docs/process/releases/. v1.3.0 went out still saying 1.2.3; this catches that the
// moment the notes are drafted.
const parse = (v: string) => v.split('.').map(Number);
const newer = (a: string, b: string) => {
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

const releases = new URL('../docs/process/releases/', import.meta.url);
const newestNotes = () =>
  readdirSync(releases)
    .map((f) => /^v(\d+\.\d+\.\d+)\.md$/.exec(f)?.[1])
    .filter((v): v is string => v !== undefined)
    .reduce((a, b) => (newer(b, a) ? b : a));

// “In short”: the lines What’s new shows (news.json), written the same in the release's notes.
const inShort = (groups: (typeof news.releases)[number]['groups']) =>
  [
    '## In short',
    ...groups.flatMap((g) => [`### ${g.title}`, ...g.lines.map((line) => `- ${line}`)]),
    '## What a player gets',
  ].join('\n');
/** The same part of the notes, blank lines aside; empty if they have no such section. */
const shortOf = (notes: string) =>
  (/^## In short$[\s\S]*?(?=^## (?!In short$))^## .*$/m.exec(notes)?.[0] ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');

describe('the version', () => {
  it('in package.json is the newest release’s', () => {
    const newest = newestNotes();
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    expect(pkg.version).toBe(newest);
  });

  it('is the newest one What’s new tells of', () => {
    expect(news).toHaveProperty('releases.0.version', newestNotes());
  });

  it('has What’s new tell of its releases newest first', () => {
    const versions = news.releases.map((r) => r.version);
    const misplaced = versions.filter((v, i) => i > 0 && !newer(versions[i - 1] ?? '', v));
    expect(misplaced).toEqual([]);
  });

  it('gives no two groups shown together, those of one X.Y, the same title', () => {
    const titles = news.releases.flatMap((r) =>
      r.groups.map((g) => `${r.version.replace(/\.\d+$/, '')}: ${g.title}`),
    );
    expect(titles.filter((t, i) => titles.indexOf(t) !== i)).toEqual([]);
  });

  it('has each release’s notes begin with the lines What’s new shows', () => {
    for (const { version, groups } of news.releases) {
      const file = new URL(`v${version}.md`, releases);
      const notes = existsSync(file) ? readFileSync(file, 'utf8') : '';
      const expected = inShort(groups);
      const why = `v${version}.md, before “What a player gets”, needs:\n\n${expected}\n`;
      expect.soft(shortOf(notes), why).toBe(expected);
    }
  });

  it('finds no short lines in notes without the section', () => {
    expect(shortOf('# 9.9.9\n\n## What a player gets\n\n- A thing.\n')).toBe('');
  });
});
