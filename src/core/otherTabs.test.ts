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
