// The landing page and its words (docs/design/landing/copy.md) must agree: every FAQ question there is on the page.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const copy = read('../docs/design/landing/copy.md');
const page = read('../welcome/index.html');

const section = copy.split('## Nour’s window: questions')[1]?.split('\n## ')[0] ?? '';
const questions = [...section.matchAll(/^- \*\*(.+?)\*\*/gm)].map((m) => m[1] ?? '');

describe('the landing page FAQ', () => {
  it('has the nine questions of copy.md', () => {
    expect(questions).toHaveLength(9);
  });

  it('shows each question as a summary', () => {
    expect(questions).not.toEqual([]);
    for (const q of questions) expect.soft(page, q).toContain(`<summary>${q}</summary>`);
  });

  it('has no more questions than copy.md', () => {
    expect(page.match(/<summary>/g)).toHaveLength(questions.length);
  });
});
