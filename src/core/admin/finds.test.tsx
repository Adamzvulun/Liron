// The keeper's room's small finds (#1415) that need the panels at work, not only their views.
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasDraft } from './draft.ts';
import { Errors } from './Errors.tsx';
import { Message } from './Message.tsx';
import { Messages } from './Messages.tsx';
import { WAIT_MS } from './noAnswer.ts';
import { PlayerActions } from './PlayerActions.tsx';
import { Players } from './Players.tsx';
import { Requests } from './Requests.tsx';

// No DOM here: a panel is called as a function, with its hooks kept by hand between calls.
// 'walk' calls a part of the tree to reach its buttons; 'real' is React's own, for the markup.
const h = vi.hoisted(() => ({
  mode: 'real' as 'hand' | 'walk' | 'real',
  slots: [] as unknown[],
  at: 0,
  effects: [] as [() => unknown, unknown[] | undefined][],
  drafts: [] as { kind: string; dirty: boolean; maybe?: boolean }[],
  history: null as unknown,
  db: {} as { rpc: (fn: string, args?: unknown) => unknown },
}));
vi.mock('react', async (real) => {
  const r = await real<typeof import('react')>();
  const slot = (first: unknown) => {
    const i = h.at++;
    if (!(i in h.slots)) h.slots[i] = typeof first === 'function' ? first() : first;
    return i;
  };
  const effect = (run: () => undefined, deps?: unknown[]) => {
    if (h.mode === 'hand') h.effects.push([run, deps]);
  };
  return {
    ...r,
    useState: (first: unknown) => {
      if (h.mode === 'real') return r.useState(first);
      if (h.mode === 'walk') return [typeof first === 'function' ? first() : first, () => {}];
      const i = slot(first);
      const slots = h.slots;
      const set = (next: unknown) =>
        (slots[i] = typeof next === 'function' ? next(slots[i]) : next);
      return [slots[i], set];
    },
    useRef: (first: unknown) => {
      if (h.mode === 'real') return r.useRef(first);
      return h.mode === 'walk' ? { current: first } : h.slots[slot({ current: first })];
    },
    useContext: (c: React.Context<unknown>) => (h.mode === 'real' ? r.useContext(c) : null),
    useEffect: effect,
    useLayoutEffect: effect,
  };
});
vi.mock('./draft.ts', async (real) => ({
  ...(await real<typeof import('./draft.ts')>()),
  useDraft: (kind: string, dirty: boolean, maybe?: boolean) =>
    void h.drafts.push({ kind, dirty, maybe: maybe || undefined }),
  leavesAsked: () => 0,
}));
vi.mock('../auth/supabase.ts', () => ({ supabase: h.db }));
vi.mock('../auth/pageAccount.ts', async (real) => ({
  ...(await real<typeof import('../auth/pageAccount.ts')>()),
  ownSession: async () => ({ access_token: 't' }),
}));
vi.mock('../router.ts', async (real) => ({
  ...(await real<typeof import('../router.ts')>()),
  useHistoryState: () => h.history,
}));

/** A panel that stays: each `draw()` is one render, with the effects whose deps moved. */
function mount<P>(Panel: (props: P) => unknown, props: P) {
  const slots: unknown[] = [];
  const ran: (unknown[] | undefined)[] = [];
  return () => {
    Object.assign(h, { slots, at: 0, effects: [], drafts: [], mode: 'hand' });
    const tree = Panel(props) as ReactElement<Record<string, never>>;
    h.mode = 'real';
    h.effects.forEach(([run, deps], i) => {
      const was = ran[i];
      if (was && deps?.every((d, j) => Object.is(d, was[j]))) return;
      ran[i] = deps;
      run();
    });
    return tree;
  };
}
const html = (tree: ReactElement) => renderToStaticMarkup(tree);
const settle = () => new Promise((done) => setTimeout(done));

type Props = { onClick?: () => void; children?: ReactNode };
const textOf = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  return isValidElement<Props>(node) ? textOf(node.props.children) : '';
};
/** The press of the button with these words, wherever in the drawn tree it is. */
function pressOf(node: ReactNode, words: RegExp): (() => void) | undefined {
  if (Array.isArray(node)) return node.map((n) => pressOf(n, words)).find(Boolean);
  if (!isValidElement<Props>(node)) return undefined;
  if (node.props.onClick && words.test(textOf(node))) return node.props.onClick;
  if (typeof node.type !== 'function') return pressOf(node.props.children, words);
  h.mode = 'walk';
  const part = (node.type as (p: Props) => ReactNode)(node.props);
  h.mode = 'real';
  return pressOf(part, words);
}

/** A database call, as the client hands it out: awaited, or cut off by a signal. */
const call = (answer: Promise<unknown>) => Object.assign(answer, { abortSignal: () => answer });
const ok = (data: unknown = null) => call(Promise.resolve({ data, error: null }));
const lost = () => call(Promise.reject(new Error('Failed to fetch')));
const never = () => call(new Promise(() => {}));

beforeEach(() => {
  h.history = null;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('document', { getElementById: () => null, activeElement: null });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Decline that isn’t answered yet, or ever', () => {
  const ask = (name: string) => ({
    id: name,
    name,
    email: `${name.toLowerCase()}@x.com`,
    learn: null,
    created_at: '2027-03-01T10:00:00Z',
  });
  const room = async (decline: () => unknown) => {
    const client = {
      rpc: (fn: string) => (fn === 'admin_requests' ? ok([ask('Asker'), ask('Other')]) : decline()),
    } as never;
    const draw = mount(Requests, { client });
    draw();
    await settle();
    (draw().props as unknown as { onDecline: (id: string) => void }).onDecline('Asker');
    return draw;
  };

  it('says it is on its way', async () => {
    const draw = await room(never);
    expect(html(draw())).toContain('Declining…');
    // Said too: the focus has left the button.
    expect(html(draw())).toMatch(/<p role="status"[^>]*><span[^>]*>Declining…/);
  });
  it('names the request when no answer came', async () => {
    const draw = await room(lost);
    await vi.waitFor(() => expect(html(draw())).toContain('may have been declined'));
    const out = html(draw());
    const above = /<p role="alert">([^<]*)<\/p>/.exec(out)?.[1] ?? '';
    const card = out.split('<li').find((c) => c.includes('asker@x.com')) ?? '';
    // At the top by name, or on that card.
    expect(above.includes('Asker') || card.includes('may have been declined'), above).toBe(true);
  });
});

describe('an invite answered “sent” while a Decline is out', () => {
  const row = {
    id: 'r1',
    name: 'Asker',
    email: 'asker@x.com',
    learn: null,
    created_at: '2027-03-01T10:00:00Z',
  };
  const refused = () =>
    call(Promise.resolve({ data: null, error: { message: 'no such request' } }));
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['done', ok],
    ['refused as gone', refused],
    ['lost, and gone from the list', lost],
  ])('still says so when the Decline ends %s', async (_, end) => {
    vi.useFakeTimers();
    let sent: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', () => new Promise((done) => (sent = done)));
    let rows = [row];
    let finish: () => void = () => {};
    const client = {
      rpc: (fn: string) =>
        fn === 'admin_requests'
          ? ok(rows)
          : call(new Promise<void>((done) => (finish = done)).then(end)),
    } as never;
    const draw = mount(Requests, { client });
    type View = { onAccept: (id: string) => void; onDecline: (id: string) => void };
    const view = () => draw().props as unknown as View;
    const pass = async (ms = 0) => {
      await vi.advanceTimersByTimeAsync(ms);
      draw();
    };
    draw();
    await pass();
    view().onAccept('r1');
    await pass(15_000);
    view().onDecline('r1');
    expect(html(draw())).toContain('Declining…');
    sent(new Response(JSON.stringify({ already: false })));
    await pass();
    rows = [];
    finish();
    await pass();
    expect(html(draw())).not.toContain('Declining…');
    expect(html(draw())).toContain('Invite sent.');
  });
});

describe('Mark as fixed', () => {
  const group = {
    message: 'The lantern broke',
    version: '1.4',
    n: 2,
    players: 1,
    last_seen: '2027-03-05T10:00:00Z',
    route: '/caravanserai',
    example_id: 1,
  };
  /** `undo`: what the database does with the Undo, the first time it is pressed. */
  /** `lost done`: the mark is taken out, then the answer is lost. */
  type Undo = 'taken' | 'refused' | 'lost' | 'lost done' | 'silent';
  const room = async (mark: 'taken' | 'silent', undo: Undo = 'taken') => {
    /** `read`: what reading the list does from now on. */
    const server = {
      fixed: false,
      refuseMark: false,
      undos: [] as unknown[],
      read: 'ok' as 'ok' | 'held' | 'fails' | 'never' | 'too old',
      release: () => {},
    };
    const other = { ...group, message: 'The bell cracked', example_id: 2 };
    const client = {
      rpc: (fn: string, args?: unknown) => {
        if (fn === 'admin_errors') {
          const rows = server.fixed || server.read === 'too old' ? [other] : [group, other];
          if (server.read === 'never') return never();
          if (server.read === 'fails') return call(Promise.resolve({ error: { message: 'no' } }));
          if (server.read === 'held')
            return call(new Promise((r) => (server.release = () => r({ data: rows }))));
          return ok(rows);
        }
        if (fn === 'admin_mark_error_fixed') {
          if (mark === 'silent') return never();
          if (server.refuseMark) return call(Promise.resolve({ error: { message: 'no' } }));
          server.fixed = true;
          return ok();
        }
        server.undos.push([fn, args]);
        if (undo === 'silent') return never();
        if (undo === 'refused') return call(Promise.resolve({ error: { message: 'no' } }));
        if (undo === 'lost') return lost();
        server.fixed = false;
        return undo === 'lost done' ? lost() : ok();
      },
    } as never;
    const draw = mount(Errors, { client });
    draw();
    await settle();
    pressOf(draw(), /^Mark as fixed$/)?.();
    return { draw, server };
  };
  const marked = async (undo?: Undo) => {
    const r = await room('taken', undo);
    await vi.waitFor(() => expect(html(r.draw())).toContain('as fixed.'));
    return r;
  };

  it('says it is on its way', async () => {
    const { draw } = await room('silent');
    expect(html(draw())).toContain('Marking…');
  });
  it('can be undone, once however often it is pressed, and the group comes back', async () => {
    const { draw, server } = await marked();
    const undo = pressOf(draw(), /^Undo$/);
    expect(undo, 'a button to take it back').toBeDefined();
    undo?.();
    pressOf(draw(), /Undo/)?.(); // a double tap
    await vi.waitFor(() => expect(html(draw())).toContain('>The lantern broke</strong>'));
    expect(server.undos).toEqual([
      ['admin_unmark_error_fixed', { p_message: group.message, p_version: group.version }],
    ]);
    expect(html(draw())).not.toContain('as fixed.');
    expect(html(draw())).toContain('Brought “The lantern broke” back.');
  });
  it('keeps the Undo when it is refused', async () => {
    const { draw } = await marked('refused');
    pressOf(draw(), /^Undo$/)?.();
    await vi.waitFor(() => expect(html(draw())).toContain('Couldn’t undo it. Try again.'));
    expect(html(draw())).toContain('as fixed.');
    expect(pressOf(draw(), /^Undo$/)).toBeDefined();
  });
  it('says an Undo with no answer may have gone through', async () => {
    const { draw } = await marked('lost');
    pressOf(draw(), /^Undo$/)?.();
    await vi.waitFor(() => expect(html(draw())).toContain('No answer. It may have been undone.'));
    expect(pressOf(draw(), /^Undo$/)).toBeDefined();
  });
  it('sees in the list that an Undo with no answer went through', async () => {
    const { draw } = await marked('lost done');
    pressOf(draw(), /^Undo$/)?.();
    await vi.waitFor(() => expect(html(draw())).toContain('Brought “The lantern broke” back.'));
    expect(pressOf(draw(), /^Undo$/)).toBeUndefined();
  });
  it('keeps the Undo through the next mark, and after it is refused', async () => {
    const { draw, server } = await marked();
    server.refuseMark = true;
    pressOf(draw(), /^Mark as fixed$/)?.();
    // On its way: the Undo waits.
    expect(html(draw())).toMatch(/aria-disabled="true"[^>]*>Undo</);
    await vi.waitFor(() => expect(html(draw())).toContain('Couldn’t mark it fixed'));
    pressOf(draw(), /^Undo$/)?.();
    await vi.waitFor(() => expect(html(draw())).toContain('Brought “The lantern broke” back.'));
  });
  const WAITS = /aria-disabled="true"[^>]*>Mark as fixed</;
  it('has the other cards wait while a mark or an Undo is on its way', async () => {
    const marking = await room('silent');
    expect(html(marking.draw())).toMatch(WAITS);
    const { draw, server } = await marked('silent');
    expect(html(draw())).not.toMatch(WAITS);
    pressOf(draw(), /^Undo$/)?.();
    expect(html(draw())).toMatch(WAITS);
    pressOf(draw(), /^Mark as fixed$/)?.(); // does nothing
    expect(html(draw())).not.toContain('Marking…');
    expect(server.undos).toHaveLength(1);
  });
  /** Undo pressed, and the list read after it does `read`. */
  const undone = async (read: 'held' | 'fails' | 'too old') => {
    const r = await marked();
    r.server.read = read;
    pressOf(r.draw(), /^Undo$/)?.();
    return r;
  };
  it('says the group is back only once the list shows it', async () => {
    const { draw, server } = await undone('held');
    for (let i = 0; i < 3; i++) {
      await settle();
      draw();
    }
    expect(html(draw())).toContain('Undoing…');
    expect(html(draw())).not.toContain('Brought');
    server.release();
    await vi.waitFor(() => expect(html(draw())).toContain('Brought “The lantern broke” back.'));
    expect(html(draw())).toContain('>The lantern broke</strong>');
    expect(html(draw())).not.toContain('Undo');
  });
  it('claims no more than that it’s undone when the list can’t be read', async () => {
    const { draw } = await undone('fails');
    await vi.waitFor(() => expect(html(draw())).toContain('It’s undone.'));
    expect(html(draw())).toContain('Couldn’t load the errors.');
    expect(html(draw())).not.toContain('Brought');
  });
  it('says an older group is unmarked though this time doesn’t show it', async () => {
    const { draw } = await undone('too old');
    await vi.waitFor(() =>
      expect(html(draw())).toContain(
        '“The lantern broke” is no longer marked as fixed. It wasn’t seen in the last 7 days.',
      ),
    );
    expect(html(draw())).not.toContain('Brought');
  });
  it('gives up on a list that never comes', async () => {
    const { draw, server } = await marked();
    server.read = 'never';
    vi.useFakeTimers();
    try {
      pressOf(draw(), /^Undo$/)?.();
      for (let i = 0; i < 3; i++) {
        await vi.advanceTimersByTimeAsync(WAIT_MS);
        draw();
      }
      expect(html(draw())).toContain('It’s undone.');
      expect(html(draw())).toContain('Couldn’t load the errors.');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the player list after a call with no answer', () => {
  const dana = {
    id: '1',
    name: 'Dana',
    email: 'dana@x.com',
    created_at: '2027-03-01T10:00:00Z',
    last_day: '2027-03-04',
    level: 4,
    gold: 7,
    gems: 2,
    banned: false,
  };
  /** What Players hands the open page. */
  type Page = { onLost: (what: 'access' | 'delete') => void; onGifted: () => void };
  const room = async () => {
    const server = { down: false, rows: [dana] };
    h.db.rpc = (fn: string) =>
      fn !== 'admin_players'
        ? ok([])
        : server.down
          ? call(Promise.resolve({ data: null, error: { message: 'boom' } }))
          : ok([...server.rows]);
    h.history = { keeper: { player: '1' } };
    const draw = mount(Players, {});
    const redraw = async () => {
      draw();
      await settle();
      return draw();
    };
    const tree = await redraw();
    const page = (tree.props as unknown as { children: ReactElement<Page> }).children.props;
    return { server, page, redraw };
  };

  it('has Try again beside the mark, which clears once the service is back', async () => {
    const { server, page, redraw } = await room();
    server.down = true;
    page.onLost('access');
    page.onGifted(); // what the page asks after any such call: read the list again
    await redraw();
    h.history = null; // back to the list
    expect(html(await redraw())).toContain('Access unknown');
    const again = pressOf(await redraw(), /try again/i);
    expect(again, 'Try again beside the mark').toBeDefined();
    // Still down: the list stays, and so does what it doesn’t know.
    again?.();
    await redraw();
    expect(html(await redraw())).toContain('dana@x.com');
    expect(html(await redraw())).toContain('Access unknown');
    server.down = false;
    pressOf(await redraw(), /try again/i)?.();
    await redraw();
    expect(html(await redraw())).not.toContain('Access unknown');
  });

  it('a lost Delete that did delete leaves no page to act on', async () => {
    const { server, page, redraw } = await room();
    server.rows = [];
    page.onLost('delete');
    page.onGifted();
    await redraw();
    const out = html(await redraw());
    expect(out).not.toContain('Delete account');
    expect(out).not.toMatch(/>Give<\/button>/);
    expect(out).toMatch(/Deleted Dana|no longer exists|was deleted/);
  });
});

describe('a delete on its way', () => {
  it('is something leaving would lose, until its call ends', async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', () => new Promise((done) => (answer = done)));
    vi.stubGlobal('window', new EventTarget());
    const draw = mount(PlayerActions, {
      player: '1',
      name: 'Dana',
      roads: [],
      client: { rpc: never, auth: {} } as never,
    });
    type View = { onDeleteAsk: (a: boolean) => void; onTyped: (v: string) => void } & {
      onDelete: () => void;
    };
    const view = () => draw().props as unknown as View;
    view().onDeleteAsk(true);
    view().onTyped('Dana');
    view().onDelete();
    // Not tied to the page's effects: it is still held when the page has closed.
    expect(hasDraft('delete')).toBe(true);
    await settle();
    answer(new Response('{}'));
    await vi.waitFor(() => expect(hasDraft('delete')).toBe(false));
  });
});

describe('a Post with no answer, and the box changed meanwhile', () => {
  /** Posts “The first”; `lose` then drops the answer, and the board turns out to show it. */
  const posted = async () => {
    const server = { board: [] as { text: string }[], sent: false, lose: () => {} };
    const read = () => Promise.resolve({ data: server.board, error: null });
    const chain = { select: () => chain, order: () => chain, limit: () => chain };
    const client = {
      from: () => ({ ...chain, limit: () => ({ abortSignal: read }) }),
      rpc: () => {
        server.sent = true;
        server.board = [{ text: 'The first' }];
        return call(new Promise((_, no) => (server.lose = () => no(new Error('Failed to fetch')))));
      },
    } as never;
    // The query is select, order, limit, then the signal.
    Object.assign(chain, { order: () => ({ limit: () => ({ abortSignal: read }) }) });
    const draw = mount(Message, { client });
    type View = { onText: (t: string) => void; onDays: (d: string) => void; onPost: () => void };
    const view = () => draw().props as unknown as View;
    view().onText('The first');
    view().onPost();
    await vi.waitFor(() => expect(server.sent).toBe(true));
    return { server, draw, view };
  };

  it('doesn’t say “This message” of the text that is no longer in the box', async () => {
    const { server, draw, view } = await posted();
    view().onText('The second');
    server.lose();
    const note = () => /<p role="(?:status|alert)">([^<]*)<\/p>/.exec(html(draw()))?.[1] ?? '';
    await vi.waitFor(() => expect(note()).toMatch(/board/));
    expect(note()).not.toContain('This message is on the board');
  });

  it('calls the text unsent, not “may be up”, when the board doesn’t show it', async () => {
    const { server, draw } = await posted();
    server.board = [];
    server.lose();
    await vi.waitFor(() => expect(html(draw())).toContain('post it again'));
    draw();
    expect(h.drafts).toEqual([{ kind: 'message', dirty: true }]);
  });

  it('doesn’t call unsent what the board shows, though Days changed', async () => {
    const { server, draw, view } = await posted();
    view().onDays('9');
    server.lose();
    await vi.waitFor(() => expect(html(draw())).toContain('on the board, so'));
    draw();
    expect(h.drafts).toEqual([{ kind: 'message', dirty: false }]);
  });

  it('doesn’t call the text unsent while it is on its way, if only Days changed', async () => {
    const { draw, view } = await posted();
    view().onDays('9');
    draw();
    expect(h.drafts).toEqual([{ kind: 'message', dirty: false }]);
  });
});

describe('coming back to Home reads requests and messages again', () => {
  const ask = (id: string) => ({
    id,
    name: id,
    email: `${id.toLowerCase()}@x.com`,
    learn: null,
    created_at: '2027-03-01T10:00:00Z',
  });
  const message = {
    id: 'm1',
    name: 'Dana',
    kind: 'bug',
    body: 'It froze.',
    created_at: '2027-03-01T10:00:00Z',
    closed_at: null,
    answer: null,
  };
  /** A list read once, and then again as `later` says. */
  const read = async <P extends { round: number }>(
    Panel: (props: P) => unknown,
    first: unknown[],
  ) => {
    const server = { answer: () => ok(first) };
    const client = { rpc: () => server.answer() } as never;
    const props = { client, round: 0 } as unknown as P;
    const draw = mount(Panel, props);
    draw();
    await settle();
    draw();
    return {
      draw,
      again: async (later: () => unknown) => {
        server.answer = later as typeof server.answer;
        props.round++;
        draw();
        const during = html(draw());
        await settle();
        return { during, after: html(draw()) };
      },
    };
  };

  it('keeps an answered request card beside what is new', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ already: false })));
    const { draw, again } = await read(Requests, [ask('Asker')]);
    (draw().props as unknown as { onAccept: (id: string) => void }).onAccept('Asker');
    await vi.waitFor(() => expect(html(draw())).toContain('Invite sent.'));
    const { during, after } = await again(() => ok([ask('Newcomer')]));
    expect(during).not.toContain('Loading');
    expect(after).toContain('Invite sent.');
    expect(after).toContain('newcomer@x.com');
  });

  it('keeps a typed answer beside what is new', async () => {
    const { draw, again } = await read(Messages, [message]);
    (draw().props as unknown as { onDraft: (id: string, t: string) => void }).onDraft(
      'm1',
      'Soon.',
    );
    const { during, after } = await again(() => ok([message, { ...message, id: 'm2' }]));
    expect(during).not.toContain('Loading');
    expect(after).toContain('>Soon.</textarea>');
    expect(after).toContain('Messages: 2 open');
  });

  it('keeps each list when the read fails', async () => {
    for (const [Panel, row, shown] of [
      [Requests, ask('Asker'), 'asker@x.com'],
      [Messages, message, 'It froze.'],
    ] as const) {
      const { again } = await read(Panel as typeof Messages & ((p: { round: number }) => unknown), [
        row,
      ]);
      const { during, after } = await again(lost);
      expect(during).toContain(shown);
      expect(after).toContain(shown);
      expect(after).not.toContain('role="alert"');
      expect(console.warn).toHaveBeenLastCalledWith(
        expect.stringContaining('reading them again'),
        expect.anything(),
      );
    }
  });

  it('doesn’t bring back a request or message cleared while the read was out', async () => {
    for (const [Panel, row, press, shown] of [
      [Requests, ask('Asker'), 'onDecline', 'asker@x.com'],
      [Messages, message, 'onClose', 'Close</button>'],
    ] as const) {
      let answer: (rows: unknown) => void = () => {};
      const late = () => call(new Promise((done) => (answer = done)));
      const server = { list: () => ok([row]) };
      const client = {
        rpc: (fn: string) => (/^admin_(requests|messages)$/.test(fn) ? server.list() : ok()),
      } as never;
      const props = { client, round: 0 };
      const draw = mount(Panel as typeof Messages & ((p: { round: number }) => unknown), props);
      draw();
      await settle();
      server.list = late;
      props.round = 1;
      draw();
      (draw().props as unknown as Record<string, (id: string) => void>)[press]?.(row.id);
      await settle();
      answer({ data: [row], error: null });
      await settle();
      expect(html(draw())).not.toContain(shown);
    }
  });
});
