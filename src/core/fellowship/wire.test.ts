import type { Db } from '../auth/db.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GONE_AFTER_MS,
  LineWatch,
  LOST_AFTER_MS,
  supabaseWire,
  wireTopic,
  type WireState,
} from './wire.ts';
import { isPageAccount } from '../auth/pageAccount.ts';

const watch = () => {
  const seen: WireState[] = [];
  return { w: new LineWatch((s) => seen.push(s)), seen };
};

describe('the wire’s name', () => {
  it('is the same from both sides', () => {
    expect(wireTopic('b', 'a')).toBe('wire:a:b');
    expect(wireTopic('a', 'b')).toBe('wire:a:b');
  });
});

describe('watching the line (task 3.6)', () => {
  it('waits on the line until the friend is heard, then is open', () => {
    const { w, seen } = watch();
    w.status('SUBSCRIBED', 0);
    w.heard(1000);
    expect(seen).toEqual(['waiting', 'open']);
  });

  it('a friend silent too long, or saying goodbye, is waited for again', () => {
    const { w, seen } = watch();
    w.status('SUBSCRIBED', 0);
    w.heard(0);
    w.tick(GONE_AFTER_MS - 1);
    expect(w.state).toBe('open');
    w.tick(GONE_AFTER_MS + 1);
    expect(w.state).toBe('waiting');
    w.heard(GONE_AFTER_MS + 2);
    w.left(GONE_AFTER_MS + 3);
    expect(seen).toEqual(['waiting', 'open', 'waiting', 'open', 'waiting']);
  });

  it('a drop says so, recovers by itself, or is lost after a while', () => {
    const { w } = watch();
    w.status('SUBSCRIBED', 0);
    w.heard(0);
    w.status('CHANNEL_ERROR', 100);
    expect(w.state).toBe('dropped');
    w.status('SUBSCRIBED', 2000);
    w.heard(2000);
    expect(w.state).toBe('open');
    w.status('TIMED_OUT', 3000);
    w.tick(3000 + LOST_AFTER_MS + 1);
    expect(w.state).toBe('lost');
    // Lost is final for this line: "Try again" opens a new one.
    w.status('SUBSCRIBED', 3000 + LOST_AFTER_MS + 2);
    expect(w.state).toBe('lost');
  });

  it('a line refused at the start fails', () => {
    const { w, seen } = watch();
    w.status('CHANNEL_ERROR', 0);
    expect(seen).toEqual(['failed']);
  });
});

describe('closing the line (review, 2026-11-19)', () => {
  it('tells the screen nothing more once it has closed it', async () => {
    const handlers = new Map<string, (m: { payload: unknown }) => void>();
    let onStatus: (s: string) => void = () => {};
    const channel = {
      on: (_t: string, { event }: { event: string }, f: (m: { payload: unknown }) => void) => {
        handlers.set(event, f);
        return channel;
      },
      subscribe: (f: (s: string) => void) => {
        onStatus = f;
        return channel;
      },
      send: async () => 'ok',
    };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'a' } } } }) },
      live: async () => ({
        setAuth: async () => {},
        channel: () => channel,
        // Supabase reports CLOSED to the channel as it's removed.
        removeChannel: async () => onStatus('CLOSED'),
      }),
    };
    const states: string[] = [];
    const edges: unknown[] = [];
    const link = supabaseWire(client as unknown as Db, async () => []).open('b', {
      onState: (s) => states.push(s),
      onEdge: (e) => edges.push(e),
    });
    await vi.waitFor(() => expect(handlers.has('key')).toBe(true));
    onStatus('SUBSCRIBED');
    handlers.get('key')?.({ payload: { d: 1, t: 5 } });
    expect(edges).toHaveLength(1);
    const before = [...states];
    link.close();
    await Promise.resolve();
    handlers.get('key')?.({ payload: { d: 0, t: 9 } });
    onStatus('CLOSED');
    expect(edges).toHaveLength(1);
    expect(states).toEqual(before);
  });

  /** A line by hand: its statuses and the friend’s messages are played in, what it sends kept. */
  async function byHand() {
    let onStatus: (s: string) => void = () => {};
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const handlers = new Map<string, (m: { payload: unknown }) => void>();
    const sent: string[] = [];
    const channel = {
      state: 'joined',
      on: (_t: string, { event }: { event: string }, f: (m: { payload: unknown }) => void) => (
        handlers.set(event, f),
        channel
      ),
      subscribe: (f: (s: string) => void) => ((onStatus = f), channel),
      send: async (m: { event: string }) => void sent.push(m.event),
    };
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'a' } } } }) },
      live: async () => ({
        setAuth: async () => {},
        channel: () => channel,
        removeChannel: async () => {},
      }),
    };
    const states: string[] = [];
    const onEdge = vi.fn();
    const open = async () => {
      handlers.clear();
      const link = supabaseWire(client as unknown as Db, async () => []).open('b', {
        onState: (s) => states.push(s),
        onEdge,
      });
      await vi.waitFor(() => expect(handlers.has('key')).toBe(true));
      return link;
    };
    return {
      link: await open(),
      open,
      sent,
      states,
      onEdge,
      status: (s: string) => onStatus(s),
      hear: (event: string, payload: unknown = {}) => handlers.get(event)?.({ payload }),
      later: (ms: number) => (clock += ms),
    };
  }

  // The screen has said “The line is down”: nothing of theirs may sound after that (#1662).
  it('plays nothing of theirs once the line is lost, and says only goodbye', async () => {
    const line = await byHand();
    line.status('SUBSCRIBED');
    line.status('CHANNEL_ERROR');
    // Only dropped: your key still goes out.
    line.link.key(true, 1);
    expect(line.sent).toEqual(['here', 'key']);
    line.later(LOST_AFTER_MS + 1);
    line.status('CHANNEL_ERROR');
    expect(line.states.at(-1)).toBe('lost');
    line.sent.length = 0;
    // The channel comes back by itself: the friend must not be told you’re on the line.
    line.later(1_000);
    line.status('SUBSCRIBED');
    line.hear('here');
    line.hear('key', { d: 1, t: 5 });
    line.link.key(true, 1);
    expect(line.sent).toEqual([]);
    expect(line.onEdge).not.toHaveBeenCalled();
    line.link.close();
    expect(line.sent).toEqual(['bye']);
    vi.restoreAllMocks();
  });

  it('does the same after a first join that failed and then got through', async () => {
    const line = await byHand();
    line.status('TIMED_OUT');
    expect(line.states).toEqual(['failed']);
    line.later(1_000);
    line.status('SUBSCRIBED');
    line.hear('here');
    line.hear('key', { d: 1, t: 5 });
    line.link.key(true, 1);
    expect(line.sent).toEqual([]);
    expect(line.onEdge).not.toHaveBeenCalled();
    line.link.close();
    expect(line.sent).toEqual(['bye']);
    // “Try again” opens a line of its own, which talks.
    line.sent.length = 0;
    const again = await line.open();
    line.status('SUBSCRIBED');
    again.key(true, 1);
    expect(line.sent).toEqual(['here', 'key']);
    again.close();
    vi.restoreAllMocks();
  });

  it('says no goodbye on a line that was refused', async () => {
    let onStatus: (s: string) => void = () => {};
    const send = vi.fn(async () => 'ok');
    const channel = {
      state: 'errored',
      on: () => channel,
      subscribe: (f: (s: string) => void) => ((onStatus = f), channel),
      send,
    };
    const subscribed = vi.spyOn(channel, 'subscribe');
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'a' } } } }) },
      live: async () => ({
        setAuth: async () => {},
        channel: () => channel,
        removeChannel: async () => {},
      }),
    };
    const link = supabaseWire(client as unknown as Db, async () => []).open('b', {
      onState: () => {},
      onEdge: () => {},
    });
    await vi.waitFor(() => expect(subscribed).toHaveBeenCalled());
    onStatus('CHANNEL_ERROR');
    link.close();
    expect(send).not.toHaveBeenCalled();
  });
});

it('makes no channel on a line closed while the live part was loading (#1063)', async () => {
  const channel = vi.fn();
  let arrive: (live: unknown) => void = () => {};
  const live = vi.fn(() => new Promise((done) => (arrive = done)));
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'a' } } } }) },
    live,
  };
  const link = supabaseWire(client as unknown as Db, async () => []).open('b', {
    onState: () => {},
    onEdge: () => {},
  });
  await vi.waitFor(() => expect(live).toHaveBeenCalled());
  link.close();
  arrive({ setAuth: async () => {}, channel });
  await new Promise((done) => setTimeout(done));
  expect(channel).not.toHaveBeenCalled();
});

// Stays above the #1146 test, which ties the page to one account for the rest of the file.
describe('who is on the line (#1302)', () => {
  type On = (m: { payload: unknown }) => void;
  afterEach(() => void vi.restoreAllMocks());
  /** A fake line: what one tab sends reaches every other tab on it, never itself. */
  function fakeLine() {
    // A second between any two looks at the clock, so no "here" is too soon to be answered.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 1_000));
    const tabs: Map<string, On>[] = [];
    const sent: string[] = [];
    const pass = (from: Map<string, On> | null, event: string, payload: unknown) => {
      for (const tab of tabs) if (tab !== from) tab.get(event)?.({ payload });
    };
    async function tab(me: string, friend: string) {
      const on = new Map<string, On>();
      let subscribed = false;
      const channel = {
        state: 'joined',
        on: (_t: string, { event }: { event: string }, f: On) => (on.set(event, f), channel),
        subscribe: (f: (s: string) => void) => {
          tabs.push(on);
          subscribed = true;
          f('SUBSCRIBED');
          return channel;
        },
        send: async (m: { event: string; payload: unknown }) => {
          sent.push(m.event);
          pass(on, m.event, m.payload);
        },
      };
      const client = {
        auth: { getSession: async () => ({ data: { session: { user: { id: me } } } }) },
        live: async () => ({
          setAuth: async () => {},
          channel: () => channel,
          removeChannel: async () => void tabs.splice(tabs.indexOf(on), 1),
        }),
      };
      const states: WireState[] = [];
      const edges: unknown[] = [];
      const link = supabaseWire(client as unknown as Db, async () => []).open(friend, {
        onState: (s) => states.push(s),
        onEdge: (e) => edges.push(e),
      });
      await vi.waitFor(() => expect(subscribed).toBe(true));
      return { link, states, edges, state: () => states.at(-1) };
    }
    return { tab, sent, say: (event: string, payload?: unknown) => pass(null, event, payload) };
  }

  it('never takes your own other tab for the friend', async () => {
    const line = fakeLine();
    const one = await line.tab('a', 'b');
    const two = await line.tab('a', 'b');
    one.link.key(true, 5);
    expect({ states: two.states, edges: two.edges }).toEqual({ states: ['waiting'], edges: [] });
    expect(one.states).toEqual(['waiting']);
    // Each tab's own "here" and the key: your other tab is not answered.
    expect(line.sent).toEqual(['here', 'here', 'key']);
    // Nor does its goodbye take the friend off your line.
    const friend = await line.tab('b', 'a');
    two.link.close();
    expect(one.state()).toBe('open');
    one.link.close();
    friend.link.close();
  });

  it('opens at once for a real friend, hears them, and sees them go', async () => {
    const line = fakeLine();
    const mine = await line.tab('a', 'b');
    const theirs = await line.tab('b', 'a');
    expect(mine.state()).toBe('open');
    expect(theirs.state()).toBe('open');
    theirs.link.key(true, 5);
    expect(mine.edges).toEqual([{ down: true, t: 5 }]);
    theirs.link.close();
    expect(mine.state()).toBe('waiting');
    mine.link.close();
  });

  it('still takes a message that names no sender, from an older tab', async () => {
    const line = fakeLine();
    const mine = await line.tab('a', 'b');
    line.say('here', {});
    expect(mine.state()).toBe('open');
    line.say('key', { d: 1, t: 5 });
    expect(mine.edges).toEqual([{ down: true, t: 5 }]);
    line.say('bye', {});
    expect(mine.state()).toBe('waiting');
    mine.link.close();
  });

  it('shrugs off a key with no payload', async () => {
    const line = fakeLine();
    const mine = await line.tab('a', 'b');
    expect(() => line.say('key')).not.toThrow();
    expect(() => line.say('key', null)).not.toThrow();
    expect(mine.edges).toEqual([]);
    mine.link.close();
  });
});

it('opens no line as another account than the page’s (#1146)', async () => {
  isPageAccount('a');
  const live = vi.fn();
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'other' } } } }) },
    live,
  };
  const onState = vi.fn();
  const link = supabaseWire(client as unknown as Db, async () => []).open('b', {
    onState,
    onEdge: () => {},
  });
  await new Promise((done) => setTimeout(done));
  link.close();
  expect(live).not.toHaveBeenCalled();
  expect(onState).toHaveBeenCalledWith('failed');
});
