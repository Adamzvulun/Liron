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
  tab.holdReloadWhile(() => busy);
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

it('keeps the page while a subject’s save is on its way or unsent, and not once it’s through', async () => {
  const { subjectApi } = await import('./progress/subjectApi.ts');
  const { memoryStore } = await import('./progress/store.ts');
  const base = memoryStore();
  let online = false;
  const api = subjectApi<{ n: number }>(
    { id: 'morse' },
    {
      ...base,
      saveSession: async (...args: Parameters<typeof base.saveSession>) => {
        if (!online) throw new Error('offline');
        return base.saveSession(...args);
      },
    },
  );
  const saving = api.saveSession({ state: { n: 1 } });
  tab.reloadIfStale(missingFile());
  await expect(saving).rejects.toThrow('offline');
  tab.reloadIfStale(missingFile());
  expect(reload).not.toHaveBeenCalled();
  online = true;
  await api.saveSession({ state: { n: 2 } });
  await vi.advanceTimersByTimeAsync(0);
  tab.reloadIfStale(missingFile());
  expect(reload).toHaveBeenCalledTimes(1);
});
