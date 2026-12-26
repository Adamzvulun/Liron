import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WAIT_MS } from '../admin/noAnswer.ts';
import { answeredLine, sender, type Client, type Message } from './api.ts';
import { Report, Sent } from './Report.tsx';

beforeEach(() => {
  vi.stubGlobal('__APP_VERSION__', '9.9.9');
  vi.stubGlobal('window', { innerWidth: 412, innerHeight: 915 });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Answer = { data: unknown; error: { message: string } | null };
const ok = (data: unknown): Answer => ({ data, error: null });
function fake(...answers: (Answer | 'silent')[]) {
  const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => object>(() => {
    const next = answers.shift() ?? ok('ok');
    return {
      abortSignal: () => (next === 'silent' ? new Promise(() => {}) : Promise.resolve(next)),
    };
  });
  const ids = () => rpc.mock.calls.map(([, args]) => args.p_id);
  return { client: { rpc } as unknown as Client, rpc, ids };
}

describe('sending a message', () => {
  it('sends the words with what goes along, and nothing else', async () => {
    const { client, rpc } = fake();
    expect(await sender(client)('idea', 'A bell', 'Signal Tower')).toBe('sent');
    expect(rpc).toHaveBeenCalledWith('send_message', {
      p_id: expect.stringMatching(/^[\da-f-]{36}$/),
      p_kind: 'idea',
      p_body: 'A bell',
      p_place: 'Signal Tower',
      p_version: '9.9.9',
      p_user_agent: navigator.userAgent,
      p_screen: '412×915',
    });
  });

  it('a second tap while one is on its way sends nothing', async () => {
    const { client, rpc } = fake();
    const send = sender(client);
    const first = send('bug', 'Twice', 'the square');
    expect(await send('bug', 'Twice', 'the square')).toBeNull();
    expect(await first).toBe('sent');
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('keeps the id until it has arrived; other words, another kind or a new one get a new id', async () => {
    const down = { data: null, error: { message: 'boom' } };
    const { client, ids } = fake(down, ok('ok'), ok('ok'), down, down, down);
    const send = sender(client);
    expect(await send('bug', 'a', 'x')).toBe('failed');
    expect(await send('bug', 'a', 'x')).toBe('sent');
    expect(ids()[1]).toBe(ids()[0]);
    await send('bug', 'a', 'x');
    await send('bug', 'b', 'x');
    await send('idea', 'b', 'x');
    await send('idea', 'c', 'x');
    expect(new Set(ids().slice(1)).size).toBe(5);
  });

  it('gives up on an answer that never comes, and tries again under the same id', async () => {
    vi.useFakeTimers();
    const { client, ids } = fake('silent');
    const send = sender(client);
    const first = send('bug', 'Hello?', 'x');
    await vi.advanceTimersByTimeAsync(WAIT_MS);
    expect(await first).toBe('failed');
    expect(await send('bug', 'Hello?', 'x')).toBe('sent');
    expect(ids()[1]).toBe(ids()[0]);
  });

  it('says which limit, and takes an unknown answer as a failure', async () => {
    const send = sender(fake(ok('limit'), ok('full'), ok(null)).client);
    expect(await send('bug', 'a', 'x')).toBe('limit');
    expect(await send('bug', 'a', 'x')).toBe('full');
    expect(await send('bug', 'a', 'x')).toBe('failed');
  });
});

const message = (more: Partial<Message>): Message => ({
  id: 'id',
  body: '',
  created_at: '2026-12-20T12:00:00Z',
  closed_at: null,
  answer: null,
  ...more,
});

describe('the row', () => {
  it('isn’t there without a database', () => {
    expect(renderToStaticMarkup(<Report client={null} />)).toBe('');
    expect(renderToStaticMarkup(<Report client={fake().client} />)).toContain('Only Adam reads it');
  });

  it('tells of an answer only when the message closed last has one', () => {
    const answered = message({
      closed_at: new Date(2026, 11, 26, 12).toISOString(),
      answer: 'Done',
    });
    expect(answeredLine([])).toBe('');
    expect(answeredLine([message({}), answered])).toBe('Adam answered on Dec 26');
    expect(
      answeredLine([message({ closed_at: new Date(2026, 11, 27, 12).toISOString() }), answered]),
    ).toBe('');
  });

  it('sets an answer apart by its first letter, which an Arabic digit isn’t', () => {
    const shown = (answer: string) =>
      renderToStaticMarkup(<Sent messages={[message({ answer })]} />);
    expect(shown('١٢ words were added.')).not.toContain('report__rtl');
    expect(shown('١٢ كلمة')).toContain('report__rtl');
  });

  it('shows the words as letters', () => {
    const html = renderToStaticMarkup(
      <Sent messages={[message({ body: '<img src=x>', answer: '<b>no</b>' })]} />,
    );
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).toContain('&lt;b&gt;no&lt;/b&gt;');
  });
});
