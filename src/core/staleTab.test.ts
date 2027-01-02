import { beforeEach, expect, it, vi } from 'vitest';

const reload = vi.fn();
const listeners: ((e: unknown) => void)[] = [];
let store: Record<string, string>;
let tab: typeof import('./staleTab.ts');
/** An error Vite raised for a file that didn't load. */
const missingFile = () => {
  const payload = new TypeError('Failed to fetch dynamically imported module');
  listeners.forEach((l) => l({ payload }));
  return payload;
};

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z') });
  reload.mockClear();
  listeners.length = 0;
  store = {};
  vi.stubGlobal('window', {
    location: { reload },
    addEventListener: (_: string, l: (e: unknown) => void) => listeners.push(l),
  });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
  });
  tab = await import('./staleTab.ts');
  tab.watchForMissingFiles();
});

it('reloads for a missing file, and not again within a minute', () => {
  tab.reloadIfStale(missingFile());
  expect(reload).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(59_000);
  tab.reloadIfStale(missingFile());
  expect(reload).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(2_000);
  tab.reloadIfStale(missingFile());
  expect(reload).toHaveBeenCalledTimes(2);
});

it('leaves any other error to the error page', () => {
  tab.reloadIfStale(new Error('a bug while drawing'));
  tab.reloadIfStale('text');
  expect(reload).not.toHaveBeenCalled();
});

it('keeps the page while a save is still on its way', () => {
  let busy = true;
  tab.holdReloadWhile(() => busy, 'Signal Tower');
  tab.reloadIfStale(missingFile());
  expect(reload).not.toHaveBeenCalled();
  busy = false;
  tab.reloadIfStale(missingFile());
  expect(reload).toHaveBeenCalledTimes(1);
});

it('stays when offline', () => {
  vi.stubGlobal('navigator', { onLine: false });
  tab.reloadIfStale(missingFile());
  expect(reload).not.toHaveBeenCalled();
});

it('stays when storage throws, since nothing would stop a loop', () => {
  vi.stubGlobal('sessionStorage', {
    getItem: () => {
      throw new Error('blocked');
    },
  });
  tab.reloadIfStale(missingFile());
  expect(reload).not.toHaveBeenCalled();
});

/** A subject's api whose saves fail while `line.up` is false, or wait on `line.wait`. */
async function subject() {
  const { subjectApi } = await import('./progress/subjectApi.ts');
  const { memoryStore } = await import('./progress/store.ts');
  const base = memoryStore();
  const line: { up: boolean; wait?: Promise<void> } = { up: true };
  const go = async () => {
    await line.wait;
    if (!line.up) throw new Error('offline');
  };
  const api = subjectApi<{ n: number }>(
    { id: 'morse', place: 'Signal Tower' },
    {
      ...base,
      saveState: async (...a) => (await go(), base.saveState(...a)),
      saveSession: async (...a) => (await go(), base.saveSession(...a)),
    },
  );
  const tries = async () => {
    await vi.advanceTimersByTimeAsync(0);
    tab.reloadIfStale(missingFile());
    return reload.mock.calls.length;
  };
  return { api, line, tries };
}

it('keeps the page while a subject’s state is unsent, and not once it’s through', async () => {
  const { api, line, tries } = await subject();
  line.up = false;
  await expect(api.saveState({ n: 1 })).rejects.toThrow('offline');
  expect(await tries()).toBe(0);
  line.up = true;
  await api.saveState({ n: 2 });
  expect(await tries()).toBe(1);
});

it('keeps the page while a session’s XP is held, and not once it’s through', async () => {
  const { api, line, tries } = await subject();
  line.up = false;
  await expect(api.saveSession({ xp: 5 })).rejects.toThrow('offline');
  expect(await tries()).toBe(0);
  line.up = true;
  await api.saveSession({ xp: 5 });
  expect(await tries()).toBe(1);
});

// What the warning's “finish a lesson in …” rests on (#1273).
it('names the hall until the kept state has gone out with its round', async () => {
  const { api, line } = await subject();
  const places = async () => {
    await vi.advanceTimersByTimeAsync(0);
    return tab.unsentPlaces();
  };
  line.up = false;
  await expect(api.saveSession({ state: { n: 1 }, xp: 5 })).rejects.toThrow('offline');
  await expect(api.saveSession({ xp: 5 })).rejects.toThrow('offline');
  expect(await places()).toEqual(['Signal Tower']);
  line.up = true;
  await api.saveSession({ xp: 5 });
  expect(await places()).toEqual([]);
  // The kept state went with its round (#1698).
  expect(await api.loadState()).toEqual({ n: 1 });
});

it('keeps the page until the last of two overlapping saves is through', async () => {
  const { api, line, tries } = await subject();
  const first = api.saveState({ n: 1 });
  let through = () => {};
  line.wait = new Promise((done) => (through = done));
  const second = api.saveState({ n: 2 });
  await first;
  expect(await tries()).toBe(0);
  through();
  await second;
  expect(await tries()).toBe(1);
});

// A screen that can't reload by itself asks whether there is a new version (#1686).
const page = (main: string) => `<script type="module" src="/assets/${main}"></script>`;
/** The page running `main-old.js`, just reloaded, so it won't again; `serve` answers for `/`. */
function justReloaded(serve: (signal: AbortSignal) => Promise<unknown>) {
  store['waymark:reloaded-at'] = String(Date.now());
  vi.stubGlobal('document', {
    querySelector: () => ({ getAttribute: () => '/assets/main-old.js' }),
  });
  const fetch = vi.fn((_: string, o: { signal: AbortSignal }) => serve(o.signal));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const answers =
  (body: string, ok = true) =>
  () =>
    Promise.resolve({ ok, text: () => Promise.resolve(body) });

it('says there is a new version when the server’s page names another script', async () => {
  const fetch = justReloaded(answers(page('main-new.js')));
  await expect(tab.reloadOrAsk(missingFile())).resolves.toBe(true);
  expect(fetch).toHaveBeenCalledWith('/', expect.objectContaining({ cache: 'no-store' }));
  expect(reload).not.toHaveBeenCalled();
});

it.each([
  ['the same page', answers(page('main-old.js'))],
  ['a 500', answers(page('main-new.js'), false)],
  ['nonsense', answers('<h1>Sign in to this network</h1>')],
  ['a reset', () => Promise.reject(new TypeError('Failed to fetch'))],
])('claims no new version after %s', async (_, serve) => {
  justReloaded(serve);
  await expect(tab.reloadOrAsk(missingFile())).resolves.toBe(false);
});

it('gives up on a check that hangs', async () => {
  justReloaded(
    (signal) =>
      new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted')))),
  );
  const asked = tab.reloadOrAsk(missingFile());
  await vi.advanceTimersByTimeAsync(5000);
  await expect(asked).resolves.toBe(false);
});

it('waits, and asks nothing, while the reload it made is on its way', async () => {
  const fetch = justReloaded(answers(page('main-new.js')));
  store = {};
  const told = vi.fn();
  void tab.reloadOrAsk(missingFile())?.then(told);
  void tab.reloadOrAsk(missingFile())?.then(told);
  await vi.advanceTimersByTimeAsync(0);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(fetch).not.toHaveBeenCalled();
  expect(told).not.toHaveBeenCalled();
});
