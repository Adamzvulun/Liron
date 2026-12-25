import { expect, mock, test } from 'claude-code/testing';
import type { Engine, Mounted } from 'claude-code/testing';

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const;
const PANE = {
  plugin: 'factory-dashboard',
  component: 'Pane',
  requestId: 'dashboard',
  props: {
    title: 'Dashboard',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const;

type Limit = { kind: string; percentUsed: number; resetsAt?: string };

// The engine beneath the plugin: a clock and the usage reading, which a test may change.
function world(on: Parameters<typeof mock.clock>[0], rateLimits: Limit[] = []) {
  const clock = mock.clock(on, { now: Date.UTC(2026, 0, 1, 12, 0) });
  const usage = { rateLimits };
  const runs: (readonly string[])[] = [];
  const opened: string[] = [];
  const commands: string[] = [];
  on('command.register', (_, e) => {
    commands.push(`${e.name}: ${e.description}`);
    return { value: { command: e.name } };
  });
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 1 }, rateLimits: usage.rateLimits as never },
  }));
  on('session.measure', (_, e) => ({ changed: e.changed }));
  on('ui.open', (_, e) => (opened.push(e.id), { value: { isPlaced: true } }));
  on('ui.log', () => ({ value: undefined }));
  on('process.run', (_, e) => {
    runs.push(e.argv);
    const none = { stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false };
    return { value: { exitCode: 1, ...none } };
  });
  return { clock, usage, runs, opened, commands };
}

const start = async ($: Engine, clock: { advance: (ms: number) => Promise<void> }) => {
  await $.session.start({ cwd: '/', surface: null, isInteractive: false });
  await clock.advance(0);
};
const measure = ($: Engine, rateLimits: Limit[]) =>
  $.session.measure({
    context: { window: 1 } as never,
    rateLimits: rateLimits as never,
    changed: ['rateLimits'],
  });
const has = async (ui: Pick<Mounted, 'find'>, text: RegExp) =>
  (await ui.find({ type: 'Text', text })) !== undefined;

test('limits draw as bars with relative times, and no reading shows no number', async ($, on) => {
  const { clock } = world(on);
  await start($, clock);
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface });
    expect(await has(ui, /No reading yet/)).toBe(true);
    expect(await ui.find({ text: /%/ })).toBeUndefined();
    await ui.unmount();
  }
  await measure($, [
    { kind: 'five_hour', percentUsed: 34.4, resetsAt: '2026-01-01T14:15:00Z' },
    { kind: 'seven_day', percentUsed: 12 },
    { kind: 'spend_limit', percentUsed: 77 },
  ]);
  await clock.advance(5 * 60_000);
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface });
    expect(await ui.find({ text: /Five-hour limit 34% used/ })).toBeDefined();
    expect(await ui.find({ text: /Weekly limit 12% used/ })).toBeDefined();
    expect(await ui.find({ text: /77/ })).toBeUndefined();
    expect(await has(ui, /Resets in 2 h 10 min/)).toBe(true);
    expect(await has(ui, /Reset time unknown/)).toBe(true);
    expect(await has(ui, /Read 5 min ago/)).toBe(true);
    await ui.unmount();
  }
});

for (const [kind, shown, missing] of [
  ['five_hour', /Five-hour limit 40% used/, /Weekly limit: no reading/],
  ['seven_day', /Weekly limit 40% used/, /Five-hour limit: no reading/],
] as const) {
  test(`a reading of only ${kind} says the other has none`, async ($, on) => {
    const { clock } = world(on);
    await start($, clock);
    await measure($, [{ kind, percentUsed: 40 }]);
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface });
      expect(await ui.find({ text: shown })).toBeDefined();
      expect(await has(ui, missing)).toBe(true);
      await ui.unmount();
    }
  });
}

test('figures found by the poll carry no read time', async ($, on) => {
  const { clock } = world(on, [{ kind: 'five_hour', percentUsed: 50 }]);
  await start($, clock);
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' });
  expect(await has(ui, /Read time unknown/)).toBe(true);
  expect(await has(ui, /Read just now/)).toBe(false);
  await ui.unmount();
});

test('a measured reading keeps its time while the figures stay the same', async ($, on) => {
  const five = { kind: 'five_hour', percentUsed: 50 };
  const { clock, usage } = world(on);
  await start($, clock);
  usage.rateLimits = [five];
  await measure($, [five]);
  await clock.advance(5 * 60_000);
  const kept = await $.ui.mount({ ...PANE, surface: 'mobile' });
  expect(await has(kept, /Read 5 min ago/)).toBe(true);
  await kept.unmount();
  usage.rateLimits = [{ ...five, percentUsed: 51 }];
  await clock.advance(60_000);
  const changed = await $.ui.mount({ ...PANE, surface: 'mobile' });
  expect(await changed.find({ text: /Five-hour limit 51% used/ })).toBeDefined();
  expect(await has(changed, /Read time unknown/)).toBe(true);
  await changed.unmount();
});

test('104 and 0 percent are shown as read, and no bar passes its end', async ($, on) => {
  const { clock } = world(on);
  await start($, clock);
  await measure($, [
    { kind: 'five_hour', percentUsed: 104 },
    { kind: 'seven_day', percentUsed: 0 },
  ]);
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface });
    expect(await ui.find({ text: /Five-hour limit 104% used/ })).toBeDefined();
    expect(await ui.find({ text: /Weekly limit 0% used/ })).toBeDefined();
    // Only the phone gets a Progress element, as a share of its maximum.
    if (surface === 'mobile') {
      expect((await ui.find({ type: 'Progress', text: /Five-hour/ }))?.props.value).toBe(1);
    }
    await ui.unmount();
  }
});

test('a window past its reset is not shown as current', async ($, on) => {
  const { clock } = world(on, [
    { kind: 'five_hour', percentUsed: 91, resetsAt: '2026-01-01T12:10:00Z' },
  ]);
  await start($, clock);
  await clock.advance(13 * 60_000);
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' });
  expect(await has(ui, /Five-hour limit: reset 3 min ago\. No newer reading yet/)).toBe(true);
  expect(await ui.find({ text: /91/ })).toBeUndefined();
  expect(await ui.find({ type: 'Progress' })).toBeUndefined();
  await ui.unmount();
});

test(
  'no option makes it run a command or show a link',
  { options: { command: ['cat', '/x.json'], pageUrl: 'https://example.com/page' } },
  async ($, on) => {
    const { clock, runs } = world(on);
    await start($, clock);
    await $.command.run({ command: 'team-dashboard', args: '' } as never);
    const ui = await $.ui.mount({ ...PANE, surface: 'mobile' });
    await ui.press({ key: 'refresh' });
    await clock.advance(60 * 60_000);
    expect(runs).toEqual([]);
    expect(await ui.find({ type: 'Link' })).toBeUndefined();
    await ui.unmount();
  },
);

test('/team-dashboard says what it shows and opens the panel', async ($, on) => {
  const { clock, commands, opened } = world(on);
  await start($, clock);
  expect(commands).toEqual(['team-dashboard: Show your five-hour and weekly limits']);
  await $.command.run({ command: 'team-dashboard', args: '' } as never);
  expect(opened).toEqual(['dashboard']);
});

test('it opens by itself once, and only where the surface docks panes', async ($, on) => {
  const { opened } = world(on);
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e);
    return <Box />;
  });
  const band = { plugin: 'factory-dashboard', component: 'AbovePrompt', props: {} };
  for (const [surface, isFullscreen, times] of [
    ['mobile', false, 0],
    ['terminal', false, 0],
    ['terminal', true, 1],
    ['terminal', true, 1],
  ] as const) {
    const ui = await $.ui.mount({
      ...band,
      surface,
      viewport: { columns: 200, rows: 50, isFullscreen },
    } as never);
    expect(opened.length).toBe(times);
    await ui.unmount();
  }
});
