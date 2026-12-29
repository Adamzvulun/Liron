import { describe, expect, it } from 'vitest';
import { functionSong, PROBLEM_TEXT, SongError } from './api.ts';

const ask = { op: 'explain', video: 'abcdefghijk' } as const;
const reply =
  (body: unknown, status = 200) =>
  async () =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const song = (fetchFn: typeof fetch, token = async (): Promise<string | null> => 'tok') =>
  functionSong(token, fetchFn);
const problem = (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: unknown) => (e instanceof SongError ? e.problem : 'other'),
  );

describe('functionSong', () => {
  it('sends the ask with the player’s token and returns the answer', async () => {
    let seen: RequestInit | undefined;
    const got = await song(async (_url, init) => {
      seen = init;
      return new Response(JSON.stringify({ state: 'ready', left: 0 }));
    }).call(ask);
    expect(got).toEqual({ state: 'ready', left: 0 });
    expect(seen?.headers).toMatchObject({ Authorization: 'Bearer tok' });
    expect(JSON.parse(String(seen?.body))).toEqual(ask);
  });

  it('turns a known error code into its problem', async () => {
    expect(await problem(song(reply({ error: 'daily-limit' }, 429)).call(ask))).toBe('daily-limit');
  });

  it('says each refusal in its own words', async () => {
    for (const [status, code, words] of [
      [422, 'not-public', 'This video isn’t public'],
      [422, 'cant-embed', 'This video can’t play outside YouTube'],
      [429, 'daily-limit', 'The singer is resting.'],
      [429, 'site-limit', 'The singer is resting.'],
      [404, 'not-found', 'The singer can’t find that song.'],
      [503, 'not-set-up', 'The singer isn’t set up here yet.'],
      [400, 'bad-request', 'The singer couldn’t read that request.'],
      [400, 'bad-link', 'That isn’t a YouTube video link.'],
      [401, 'signed-out', 'needs a connection and your sign-in'],
      [429, 'too-many-fixes', 'That’s 20 fixes today.'],
      [429, 'too-many-pastes', 'That’s 3 pastes in 2 days.'],
      [422, 'bad-word', 'A fix is one Arabic word'],
    ] as const) {
      expect(await problem(song(reply({ error: code }, status)).call(ask))).toBe(code);
      expect(PROBLEM_TEXT[code]).toContain(words);
    }
  });

  it('puts a server’s own failure on the server, not on the player’s connection', async () => {
    expect(await problem(song(reply({ error: 'failed' }, 502)).call(ask))).toBe('server');
    expect(await problem(song(reply({ error: 'odd' }, 500)).call(ask))).toBe('server');
    expect(await problem(song(reply('<html>', 502)).call(ask))).toBe('server');
  });

  it('calls a dropped connection a failure, and no token signed out', async () => {
    const drop = async () => {
      throw new TypeError('offline');
    };
    expect(await problem(song(drop).call(ask))).toBe('failed');
    expect(await problem(song(reply({}), async () => null).call(ask))).toBe('signed-out');
  });
});
