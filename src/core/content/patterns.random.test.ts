// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { check, caseTimeout } from '../../../tests/random.ts';
import { memoryStore } from '../progress/store.ts';
import { subjectApi } from '../progress/subjectApi.ts';
import { ContentPack, Media } from './schema.ts';

// These two are tested by hand before any pack is read; the reference is what it asked the schema before (#1611).
const api = subjectApi({ id: 'arabic' }, memoryStore());
const why = (asked: Promise<unknown>) => asked.then(String, (e: Error) => e.message);

const part = fc.constantFrom('a', 'B', '7', '-', '_', '.', '/', ' ', '\n', 'é', '\u212a', 'mp3');
const text = fc.oneof(
  fc.array(part, { maxLength: 50 }).map((p) => p.join('')),
  fc.integer({ min: 0, max: 300 }).map((n) => 'a'.repeat(n)),
  fc.string(),
);
// Also what only reads as text: a list of one, a number, nothing.
const input = fc.oneof(
  { weight: 6, arbitrary: text },
  text.map((t) => [t]),
  // No key `toString`: `{ toString: 0 }` can’t be read as text at all, and no caller sends one.
  fc.anything({ key: fc.string().filter((k) => k !== 'toString') }),
);

describe('a source and a media path, whatever is asked for', () => {
  it(
    'are refused exactly where the schema refused them',
    () =>
      check(
        fc.asyncProperty(input, async (value) => {
          const asked = value as string;
          expect((await why(api.privateContent(asked))).startsWith('Invalid content source')).toBe(
            !ContentPack.shape.source.safeParse(value).success,
          );
          const path = Media.shape.path.safeParse(value);
          expect((await why(api.mediaUrl(asked))).startsWith('Invalid media path')).toBe(
            !path.success || path.data.split('/').includes('..'),
          );
        }),
        2000,
      ),
    caseTimeout,
  );
});
