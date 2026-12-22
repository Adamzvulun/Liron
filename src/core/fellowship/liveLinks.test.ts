import type { SupabaseClient } from '@supabase/supabase-js';
import { expect, it, vi } from 'vitest';
import { laterLive, laterWire } from './liveLinks.ts';

const client = {} as SupabaseClient;
const settled = () => new Promise((done) => setTimeout(done));
const spot = { room: 'home' as const, at: [2, 3] as [number, number], seat: null };

function wire() {
  const link = { key: vi.fn(), close: vi.fn() };
  const open = vi.fn(() => link);
  const load = async () =>
    ({
      supabaseWire: () => ({ friends: async () => [], open }),
    }) as unknown as typeof import('./wire.ts');
  return { link, open, load };
}

function live() {
  const link = { move: vi.fn(), close: vi.fn() };
  const join = vi.fn(() => link);
  const load = async () =>
    ({ supabaseLive: () => ({ join }) }) as unknown as typeof import('../home/liveLink.ts');
  return { link, join, load };
}

it('opens the wire once its code is here, and passes keys and the close on', async () => {
  const { link, open, load } = wire();
  const handlers = { onEdge: vi.fn(), onState: vi.fn() };
  const line = laterWire(client, async () => [], load).open('omar', handlers);
  await settled();
  expect(open).toHaveBeenCalledWith('omar', handlers);
  line.key(true, 5);
  expect(link.key).toHaveBeenCalledWith(true, 5);
  line.close();
  expect(link.close).toHaveBeenCalled();
});

it('opens no line that was closed before its code came', async () => {
  const { open, load } = wire();
  laterWire(client, async () => [], load)
    .open('omar', { onEdge: vi.fn(), onState: vi.fn() })
    .close();
  const { join, load: loadLive } = live();
  laterLive(client, loadLive).join('omar', [], vi.fn()).close();
  await settled();
  expect(open).not.toHaveBeenCalled();
  expect(join).not.toHaveBeenCalled();
});

it('says the line failed when its code can’t load, unless it was closed', async () => {
  const onState = vi.fn();
  const load = () => Promise.reject(new Error('offline'));
  laterWire(client, async () => [], load).open('omar', { onEdge: vi.fn(), onState });
  await settled();
  expect(onState).toHaveBeenCalledWith('failed');
  onState.mockClear();
  laterWire(client, async () => [], load)
    .open('omar', { onEdge: vi.fn(), onState })
    .close();
  await settled();
  expect(onState).not.toHaveBeenCalled();
});

it('tells a house where you already stand once its code is here', async () => {
  const { link, load } = live();
  const visit = laterLive(client, load).join('omar', ['omar'], vi.fn());
  visit.move({ ...spot, at: [0, 0] });
  visit.move(spot);
  await settled();
  expect(link.move.mock.calls).toEqual([[spot]]);
  visit.close();
  expect(link.close).toHaveBeenCalled();
});
