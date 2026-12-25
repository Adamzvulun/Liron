import type { ComponentProps, ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Messages, MessagesView } from './Messages.tsx';
import {
  browserOf,
  closeMessage,
  deleteMessage,
  loadMessages,
  type PlayerMessage,
} from './messagesApi.ts';

// No DOM here: the panel is called as a function, with its hooks kept by hand between calls.
const hooks = vi.hoisted(() => ({
  slots: [] as unknown[],
  at: 0,
  effects: [] as (() => void)[],
  draft: vi.fn(),
}));
vi.mock('react', async (real) => {
  const slot = (first: unknown) => {
    const i = hooks.at++;
    if (!(i in hooks.slots)) hooks.slots[i] = first;
    return i;
  };
  return {
    ...(await real<typeof import('react')>()),
    useState: (first: unknown) => {
      const i = slot(first);
      const set = (next: unknown) =>
        (hooks.slots[i] = typeof next === 'function' ? next(hooks.slots[i]) : next);
      return [hooks.slots[i], set];
    },
    useRef: (first: unknown) => hooks.slots[slot({ current: first })],
    useEffect: (effect: () => void) => void hooks.effects.push(effect),
  };
});
vi.mock('./draft.ts', () => ({ useDraft: hooks.draft }));

const message = (over: Partial<PlayerMessage>): PlayerMessage => ({
  id: 'm1',
  name: 'Dana',
  kind: 'bug',
  body: 'It froze',
  place: '/arabic',
  version: '2.1.0',
  user_agent:
    'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36',
  screen: '390x844',
  created_at: '2027-03-02T10:00:00Z',
  closed_at: null,
  answer: null,
  ...over,
});
const draw = (
  rows: Parameters<typeof MessagesView>[0]['rows'],
  extra: Partial<Parameters<typeof MessagesView>[0]> = {},
) => renderToStaticMarkup(<MessagesView rows={rows} {...extra} />);

describe('the Messages panel', () => {
  it('shows each kind, the words, the name, the date and what went along', () => {
    const html = draw([message({}), message({ id: 'm2', kind: 'idea', name: '' })]);
    for (const t of [
      'Messages: 2 open',
      'Something is broken',
      'An idea or a fix',
      'It froze',
      'Dana',
      '(no name)',
      'Mar 2, 2027',
      'Place: /arabic · Version 2.1.0 · Chrome on Android · Window 390x844',
      'The player reads this in Settings.',
    ])
      expect(html).toContain(t);
    expect(draw([message({ kind: 'other' })])).toContain('A complaint or something else');
  });
  it('keeps what a player typed as letters, with no link made of it', () => {
    const html = draw([message({ body: '<img src=x onerror=alert(1)> https://x.test' })]);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; https://x.test');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<a ');
  });
  it('keeps closed ones under a fold, with their answer', () => {
    const rows = [
      message({ id: 'm2', closed_at: '2027-03-03T10:00:00Z', answer: 'Fixed now' }),
      message({ id: 'm3', closed_at: '2027-03-03T10:00:00Z', body: 'Older' }),
    ];
    const folded = draw(rows);
    expect(folded).toContain('Messages: 0 open');
    expect(folded).toContain('No open messages.');
    expect(folded).toContain('Show closed (2)');
    expect(folded).not.toContain('Fixed now');
    const open = draw(rows, { closed: true });
    expect(open).toContain('Fixed now');
    expect(open).toContain('Closed with no answer');
    expect(open).not.toContain('<textarea');
    expect(open).not.toContain('>Close</button>');
  });
  it('shows loading, empty and error states', () => {
    expect(draw(null)).toContain('Loading messages…');
    expect(draw([])).toContain('No messages yet.');
    expect(draw([])).not.toContain('Show closed');
    expect(draw('error')).toContain('Couldn’t load the messages');
  });
  it('says on the card why a press didn’t go through, and keeps the typed answer', () => {
    const html = draw([message({})], { notes: { m1: 'out' }, drafts: { m1: 'On it' } });
    expect(html).toContain('You’re no longer signed in, so nothing was changed.');
    expect(html).toContain('Sign in again');
    expect(html).toContain('>On it</textarea>');
    expect(draw([message({})], { notes: { m1: 'failed' } })).toContain('Try again.');
  });
  it('holds the card while it sends', () => {
    const sending = draw([message({})], { notes: { m1: 'closing' } });
    expect(sending).toContain('Closing…');
    expect(sending).toContain('aria-disabled="true"');
  });
  it('asks before deleting, and says where a copy stays', () => {
    const html = draw([message({})], { asking: 'm1' });
    expect(html).toMatch(
      /Delete this message\? The player loses it too\. A copy stays in the locked weekly\s+backup for up to 90 days\./,
    );
    expect(html).toContain('id="mail-warn-m1"');
    expect(html).toContain('aria-describedby="mail-warn-m1"');
  });
  it('calls the three functions, and an error from any throws', async () => {
    const calls: unknown[][] = [];
    const answering = (error: { message: string } | null) =>
      ({
        rpc: (fn: string, args?: object) => {
          calls.push(args ? [fn, args] : [fn]);
          const call = Promise.resolve({ data: error ? null : [], error });
          return Object.assign(call, { abortSignal: () => call });
        },
      }) as never;
    const ok = answering(null);
    expect(await loadMessages(ok)).toEqual([]);
    await closeMessage(ok, 'm1', '  Done  ');
    await deleteMessage(ok, 'm1');
    expect(calls).toEqual([
      ['admin_messages'],
      ['admin_close_message', { p_id: 'm1', p_answer: 'Done' }],
      ['admin_delete_message', { p_id: 'm1' }],
    ]);
    const bad = answering({ message: 'no such message' });
    await expect(loadMessages(bad)).rejects.toThrow('no such');
    await expect(closeMessage(bad, 'm1', '')).rejects.toThrow('no such');
    await expect(deleteMessage(bad, 'm1')).rejects.toThrow('no such');
  });
  it('names the browser and the system, and shows one it can’t read as it came', () => {
    const webkit = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
    for (const [ua, name] of [
      [`(iPhone; CPU iPhone OS 17_0 like Mac OS X) ${webkit} Safari/604.1`, 'Safari on iPhone'],
      [`(Windows NT 10.0) ${webkit} Chrome/130.0 Safari/537.36 Edg/130.0`, 'Edge on Windows'],
      ['(Macintosh; Intel Mac OS X 14.0) Gecko/20100101 Firefox/130.0', 'Firefox on Mac'],
      ['something else', 'something else'],
    ] as const)
      expect(browserOf(ua)).toBe(name);
  });
});

/** The panel with one message loaded; `now()` is what it hands the view at this moment. */
async function panel(answer: () => Promise<{ error: null }>) {
  hooks.slots = [];
  const sent: string[] = [];
  const client = {
    rpc: (fn: string) => {
      if (fn === 'admin_messages') return Promise.resolve({ data: [message({})], error: null });
      sent.push(fn);
      const call = answer();
      return Object.assign(call, { abortSignal: () => call });
    },
  } as never;
  const now = () => {
    hooks.at = 0;
    hooks.effects = [];
    return (Messages({ client }) as ReactElement<ComponentProps<typeof MessagesView>>).props;
  };
  now();
  hooks.effects[0]?.(); // the load
  await vi.waitFor(() => expect(now().rows).toHaveLength(1));
  return { now, sent };
}
const never = () => new Promise<never>(() => {});

describe('the Messages panel while it works', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('keeps the question up while the delete is under way, whatever else is pressed', async () => {
    const { now, sent } = await panel(never);
    now().onAsk?.('m1');
    now().onDelete?.('m1');
    now().onDelete?.('m1');
    now().onAsk?.(null, 'm1'); // Keep
    expect(now().asking).toBe('m1');
    expect(sent).toEqual(['admin_delete_message']);
    const html = renderToStaticMarkup(<MessagesView {...now()} />);
    expect(html).toContain('aria-disabled="true">Keep</button>');
    // Another card’s Delete moves `asking`, and this card still says what it is doing.
    now().onAsk?.('m2');
    expect(renderToStaticMarkup(<MessagesView {...now()} />)).toContain('Deleting…');
  });
  it('asks nothing while a close is under way, and sends it once', async () => {
    const { now, sent } = await panel(never);
    now().onClose?.('m1');
    now().onClose?.('m1');
    now().onAsk?.('m1');
    expect(now().asking).toBe(null);
    expect(sent).toEqual(['admin_close_message']);
  });
  it('says when no answer came, since it may have gone through', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { now } = await panel(() => Promise.reject(new Error('Failed to fetch')));
    now().onClose?.('m1');
    await vi.waitFor(() => expect(now().notes?.m1).toBe('silent'));
    expect(renderToStaticMarkup(<MessagesView {...now()} />)).toContain(
      'No answer yet. It may have gone through. You can try again.',
    );
  });
  it('holds a typed answer as a draft, so leaving asks first', async () => {
    const { now } = await panel(never);
    expect(hooks.draft).toHaveBeenLastCalledWith('message', false);
    now().onDraft?.('m1', '   ');
    now();
    expect(hooks.draft).toHaveBeenLastCalledWith('message', false);
    now().onDraft?.('m1', 'On it');
    now();
    expect(hooks.draft).toHaveBeenLastCalledWith('message', true);
  });
});
