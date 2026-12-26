import { describe, expect, it, vi } from 'vitest';
import type { Db } from './auth/db.ts';
import { reportError } from './errorReport.ts';

vi.stubGlobal('__APP_VERSION__', '9.9.9');

const fake = (session: object | null, rpc = vi.fn().mockResolvedValue({ error: null })) => ({
  rpc,
  client: {
    auth: { getSession: async () => ({ data: { session } }) },
    rpc,
  } as unknown as Db,
});
const settle = () => new Promise((r) => setTimeout(r, 0));

// Only these are given; a read of the page's content (document) would throw.
vi.stubGlobal('window', {
  location: { pathname: '/arabic/slate', search: '?q=secret', hash: '#frag' },
});
vi.stubGlobal('navigator', { userAgent: 'UA' });
vi.stubGlobal(
  'document',
  new Proxy(
    {},
    {
      get: () => {
        throw new Error('read the page');
      },
    },
  ),
);

describe('reportError', () => {
  it('sends only the listed fields, and reads nothing the player typed', async () => {
    const { rpc, client } = fake({});
    const e = new Error('boom');
    e.stack = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
    reportError(e, client);
    await settle();
    const args = rpc.mock.calls[0]?.[1] as Record<string, string>;
    expect(rpc.mock.calls[0]?.[0]).toBe('report_error');
    expect(Object.keys(args).sort()).toEqual([
      'p_message',
      'p_route',
      'p_stack',
      'p_user_agent',
      'p_version',
    ]);
    expect(args.p_route).toBe('/arabic/slate');
    expect(args.p_version).toBe('9.9.9');
    expect(args.p_stack?.split('\n')).toHaveLength(10);
    expect(JSON.stringify(args)).not.toContain('secret');
  });

  it('names no sample: not in the route, the message or the stack', async () => {
    const { rpc, client } = fake({});
    const id = '5a3b1e00-0000-0000-0000-000000000001';
    const location = window.location as { pathname: string };
    const was = location.pathname;
    location.pathname = `/house/visit/${id}`;
    const e = new Error(`no room for ${id.toUpperCase()}`);
    e.stack = `Error\n    at visit (https://x/house/visit/${id}:1:1)`;
    reportError(e, client);
    location.pathname = was;
    await settle();
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_route: '/house/visit/sample' });
    expect(JSON.stringify(rpc.mock.calls[0]).toLowerCase()).not.toContain('5a3b1e00');
  });

  it('stays quiet when signed out or without a client', async () => {
    const { rpc, client } = fake(null);
    reportError(new Error('signed out'), client);
    reportError(new Error('no client'), null);
    await settle();
    expect(rpc).not.toHaveBeenCalled();
    // The same error, once signed in, is still reported.
    const signedIn = fake({});
    reportError(new Error('signed out'), signedIn.client);
    await settle();
    expect(signedIn.rpc).toHaveBeenCalledOnce();
  });

  it('keeps an apostrophe inside a quoted value from pairing with another', async () => {
    const { rpc, client } = fake({});
    reportError(new Error(`Couldn't save your name: "O'Brien"`), client);
    await settle();
    const args = rpc.mock.calls[0]?.[1] as Record<string, string>;
    expect(args.p_message).not.toContain('Brien');
  });

  it('swallows a failing call', async () => {
    const { client } = fake({}, vi.fn().mockRejectedValue(new Error('down')));
    expect(() => reportError(new Error('failing call'), client)).not.toThrow();
    await settle();
    expect(() => reportError('plain string', { auth: null } as unknown as Db)).not.toThrow();
  });

  it('blanks quoted text in the message and the stack, and caps the stack’s first line', async () => {
    const { rpc, client } = fake({});
    const e = new Error(`Bad value "hunter2" for 'name' and \`x\``);
    e.stack = `Error: Bad value "hunter2"${'!'.repeat(900)}\n    at f (a.js:1:1) "secret"`;
    reportError(e, client);
    await settle();
    const args = rpc.mock.calls[0]?.[1] as Record<string, string>;
    expect(args.p_message).toBe('Bad value "…" for \'…\' and `…`');
    expect(args.p_stack).not.toContain('hunter2');
    expect(args.p_stack).not.toContain('secret');
    expect(args.p_stack?.split('\n')[0]?.length).toBeLessThanOrEqual(300);
  });

  it('sends a message once a page load, and 20 messages at most', async () => {
    vi.resetModules();
    const { reportError: report } = await import('./errorReport.ts');
    const { rpc, client } = fake({});
    for (let i = 0; i < 5; i++) report(new Error('same'), client);
    for (let i = 0; i < 40; i++) report(new Error(`other ${i}`), client);
    await settle();
    expect(
      rpc.mock.calls.filter((c) => (c[1] as { p_message: string }).p_message === 'same'),
    ).toHaveLength(1);
    expect(rpc).toHaveBeenCalledTimes(20);
  });
});
