import { beforeEach, expect, it, vi } from 'vitest';
import { memoryStore } from './progress/store.ts';

// Signing out in one tab asks about what the others hold (#1376). Here the browser's Web Locks are
// played: a name is held from `request` until its callback's promise settles.

let locks: string[] = [];
let broken = false;
const events = new Map<string, (() => void)[]>();
const fire = (type: string) => events.get(type)?.forEach((run) => run());
let tab: typeof import('./staleTab.ts');
let subject: typeof import('./progress/subjectApi.ts');
let account: typeof import('./auth/pageAccount.ts');

beforeEach(async () => {
  vi.resetModules();
  locks = [];
  broken = false;
  events.clear();
  vi.stubGlobal('window', {
    location: { assign: vi.fn() },
    addEventListener: (type: string, run: () => void) =>
      events.set(type, [...(events.get(type) ?? []), run]),
    removeEventListener: (type: string, run: () => void) =>
      events.set(
        type,
        (events.get(type) ?? []).filter((r) => r !== run),
      ),
  });
  vi.stubGlobal('navigator', {
    onLine: true,
    locks: {
      request: async (name: string, _: unknown, run: () => Promise<void>) => {
        locks.push(name);
        await run();
        locks.splice(locks.indexOf(name), 1);
      },
      query: async () => {
        if (broken) throw new Error('refused');
        return { held: locks.map((name) => ({ name })) };
      },
    },
  });
  tab = await import('./staleTab.ts');
  subject = await import('./progress/subjectApi.ts');
  account = await import('./auth/pageAccount.ts');
  account.isPageAccount('adam');
});

const later = () => new Promise((done) => setTimeout(done));

/** A hall whose saves get through only while `net.up`. */
function hall() {
  const net = { up: false };
  const base = memoryStore();
  const store = {
    ...base,
    saveSession: async (...args: Parameters<typeof base.saveSession>) => {
      if (!net.up) throw new Error('offline');
      return base.saveSession(...args);
    },
  };
  return { net, api: subject.subjectApi({ id: 'morse', place: 'Signal Tower' }, store) };
}

it('holds a lock from the start of a save until everything is through', async () => {
  const { net, api } = hall();
  await later();
  expect(locks).toEqual([]);
  const going = api.saveSession({ xp: 1 });
  expect(locks).toEqual([expect.stringMatching(/^waymark:unsaved:adam:\w+:Signal Tower$/)]);
  await expect(going).rejects.toThrow('offline');
  await later();
  expect(locks).toHaveLength(1);
  net.up = true;
  await api.saveSession({ xp: 1 });
  await later();
  expect(locks).toEqual([]);
});

it('takes no lock it keeps for a save that gets through', async () => {
  const { net, api } = hall();
  net.up = true;
  await api.saveSession({ xp: 1 });
  await later();
  expect(locks).toEqual([]);
});

it('lets go while the page is put away, and takes it again when it comes back', async () => {
  const { api } = hall();
  await expect(api.saveSession({ xp: 1 })).rejects.toThrow();
  fire('pagehide');
  await later();
  expect(locks).toEqual([]);
  fire('pageshow');
  expect(locks).toHaveLength(1);
});

it('asks about other tabs of this account only, each place once', async () => {
  const { api } = hall();
  await expect(api.saveSession({ xp: 1 })).rejects.toThrow(); // this tab's own: not “another”
  expect(await tab.unsentElsewhere?.()).toEqual([]);
  locks.push(
    'waymark:unsaved:adam:two:Caravanserai',
    'waymark:unsaved:adam:three:Caravanserai',
    'waymark:unsaved:keeper:four:Signal Tower',
    'lock:sb-127-auth-token',
  );
  expect(await tab.unsentElsewhere?.()).toEqual(['Caravanserai']);
});

it('answers nothing where the browser can’t say', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {});
  broken = true;
  expect(await tab.unsentElsewhere?.()).toEqual([]);
  expect(said).toHaveBeenCalledOnce();
  vi.stubGlobal('navigator', { onLine: true });
  expect(await tab.unsentElsewhere?.()).toEqual([]);
  said.mockRestore();
});

it('waits a second for the browser’s answer, then takes it as nothing held', async () => {
  vi.useFakeTimers();
  const said = vi.spyOn(console, 'error').mockImplementation(() => {});
  const query = vi.fn(() => new Promise(() => {}));
  vi.stubGlobal('navigator', { onLine: true, locks: { query } });
  const answered = vi.fn();
  void tab.unsentElsewhere?.().then(answered);
  await vi.advanceTimersByTimeAsync(999);
  expect(query).toHaveBeenCalledOnce();
  expect(answered).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(answered).toHaveBeenCalledWith([]);
  expect(vi.getTimerCount()).toBe(0);
  said.mockRestore();
  vi.useRealTimers();
});

it('leaves no timer running once the browser has answered', async () => {
  vi.useFakeTimers();
  expect(await tab.unsentElsewhere?.()).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

it('answers nothing when asking about other tabs throws', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {});
  const query = vi.fn(() => {
    throw new Error('thrown');
  });
  vi.stubGlobal('navigator', { onLine: true, locks: { query } });
  expect(await tab.unsentElsewhere?.()).toEqual([]);
  expect(query).toHaveBeenCalledOnce();
  expect(said).toHaveBeenCalledOnce();
  said.mockRestore();
});

for (const [how, request] of [
  ['refuses', () => Promise.reject(new Error('refused'))],
  [
    'throws on',
    () => {
      throw new Error('thrown');
    },
  ],
] as const) {
  it(`saves as before in a browser that ${how} asking for the lock`, async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const asked = vi.fn(request);
    vi.stubGlobal('navigator', { onLine: true, locks: { request: asked } });
    const { net, api } = hall();
    await expect(async () => api.saveSession({ xp: 1 })).rejects.toThrow('offline');
    net.up = true;
    await expect(api.saveSession({ xp: 1 })).resolves.toBeUndefined();
    await expect(api.saveState({})).resolves.toBeUndefined();
    await later();
    expect(asked).toHaveBeenCalled();
    expect(said).toHaveBeenCalled();
    said.mockRestore();
  });
}

// An emailed link also asks about a round under way, for the account stored on the device (#1431).
it('tells a link of a round under way, which signing out doesn’t ask about', async () => {
  const end = tab.holdRound?.('Signal Tower');
  await later();
  expect(locks).toEqual([expect.stringMatching(/^waymark:round:adam:\w+:Signal Tower$/)]);
  end?.();
  await later();
  expect(locks).toEqual([]);
  // Another tab's: this one's own never count.
  locks = ['waymark:unsaved:adam:kept:Market:kept'];
  // Kept on the device, so a link loses nothing of it (#1698); signing out would.
  expect(await tab.workElsewhere?.('adam')).toEqual([]);
  expect(await tab.unsentElsewhere?.(undefined, true)).toEqual([]);
  expect(await tab.unsentElsewhere?.()).toEqual(['Market']);
  locks = ['waymark:round:adam:other:Signal Tower', 'waymark:unsaved:adam:other:Caravanserai'];
  expect(await tab.workElsewhere?.('adam')).toEqual(['Signal Tower', 'Caravanserai']);
  expect(await tab.workElsewhere?.('bea')).toEqual([]);
  const tabs = new Set<string>(); // the link’s words count them (#1414, 123)
  await tab.workElsewhere?.('adam', [], tabs);
  expect(tabs).toEqual(new Set(['other']));
  expect(await tab.unsentElsewhere?.()).toEqual(['Caravanserai']);
});

it('keeps what it last saw for a link while the browser can’t say', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {});
  broken = true;
  expect(await tab.workElsewhere?.('adam', ['Signal Tower'])).toEqual(['Signal Tower']);
  expect(said).toHaveBeenCalledOnce();
  said.mockRestore();
});

it('leaves no listener behind once a round has ended', async () => {
  const listening = () =>
    (events.get('pagehide')?.length ?? 0) + (events.get('pageshow')?.length ?? 0);
  const before = listening();
  for (let i = 0; i < 3; i++) {
    const end = tab.holdRound?.('Signal Tower');
    end?.();
  }
  await later();
  expect(listening()).toBe(before);
});
