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

const GOOD = JSON.stringify({
  status: ['all green'],
  waiting: [{ title: 'Approve \u001b[31mthis', url: 'https://example.com/1' }],
  now: [{ name: 'Chat 1', state: 'working', doing: 'building', agents: [] }],
  queue: [],
  done: { perDay: [], latest: [] },
  finish: { date: 'soon', history: [] },
});

// The engine beneath the plugin: a clock, the command, the usage reading.
function world(
  on: Parameters<typeof mock.clock>[0],
  answers: { stdout?: string; exitCode?: number },
  rateLimits: object[] = [],
) {
  const clock = mock.clock(on, { now: Date.UTC(2026, 0, 1, 12, 0) });
  const runs: (readonly string[])[] = [];
  const cwds: unknown[] = [];
  const opened: string[] = [];
  on('command.register', () => ({ value: { command: 'team-dashboard' } }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 1 }, rateLimits: rateLimits as never },
  }));
  on('session.measure', (_, e) => ({ changed: e.changed }));
  on('ui.open', (_, e) => (opened.push(e.id), { value: { isPlaced: true } }));
  on('ui.log', () => ({ value: undefined }));
  on('process.run', (_, e) => {
    runs.push(e.argv);
    cwds.push(e.init?.cwd);
    return {
      value: {
        exitCode: answers.exitCode ?? 0,
        stdout: answers.stdout ?? GOOD,
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    };
  });
  return { clock, runs, cwds, opened };
}

const start = async ($: Engine, clock: { advance: (ms: number) => Promise<void> }) => {
  await $.session.start({ cwd: '/', surface: null, isInteractive: false });
  await clock.advance(0);
};
const CONNECTED = { options: { command: ['cat', '/x.json'] } };
const has = async (ui: Pick<Mounted, 'find'>, text: RegExp) =>
  (await ui.find({ type: 'Text', text })) !== undefined;

test(
  'waiting items have links and a fold opens by press, on every surface',
  CONNECTED,
  async ($, on) => {
    const { clock, runs } = world(on, {});
    await start($, clock);
    expect(runs.length).toBe(1);
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface });
      expect(await has(ui, /Approve {1,2}\[31mthis/)).toBe(true);
      expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://example.com/1');
      expect(await has(ui, /All done/)).toBe(false);
      await ui.press({ key: 'queue' });
      expect(await has(ui, /All done/)).toBe(true);
      await ui.press({ key: 'queue' });
      expect(await has(ui, /All done/)).toBe(false);
      await ui.unmount();
    }
  },
);

test('limits draw as bars with relative times, and no reading says so with no number', async ($, on) => {
  const { clock } = world(on, {});
  await start($, clock);
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface });
    expect(await has(ui, /No reading yet/)).toBe(true);
    expect(await has(ui, /numbers aren’t connected yet/)).toBe(true);
    expect(await ui.find({ text: /%/ })).toBeUndefined();
    await ui.unmount();
  }
  await $.session.measure({
    context: { window: 1 } as never,
    rateLimits: [
      { kind: 'five_hour', percentUsed: 34.4, resetsAt: '2026-01-01T14:15:00Z' },
      { kind: 'seven_day', percentUsed: 12 },
      { kind: 'spend_limit', percentUsed: 77 },
    ],
    changed: ['rateLimits'],
  });
  await clock.advance(5 * 60_000);
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface });
    // Only the phone gets a Progress element; under the kit the rest get it drawn as rows.
    expect(await ui.find({ text: /Five-hour limit 34% used/ })).toBeDefined();
    expect(await ui.find({ text: /Weekly limit 12% used/ })).toBeDefined();
    expect(await ui.find({ text: /77/ })).toBeUndefined();
    if (surface === 'mobile')
      expect((await ui.find({ type: 'Progress', text: /Five-hour/ }))?.props.value).toBe(0.34);
    expect(await has(ui, /Resets in 2 h 10 min/)).toBe(true);
    expect(await has(ui, /Reset time unknown/)).toBe(true);
    expect(await has(ui, /Read 5 min ago/)).toBe(true);
    await ui.unmount();
  }
});

test('a window past its reset is not shown as current', async ($, on) => {
  const { clock } = world(on, {}, [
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

test('with no command set, nothing is ever run', async ($, on) => {
  const { clock, runs } = world(on, {});
  await start($, clock);
  await $.command.run({ command: 'team-dashboard', args: '' } as never);
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' });
  await ui.press({ key: 'refresh' });
  await clock.advance(60 * 60_000);
  expect(runs).toEqual([]);
  expect(await ui.find({ type: 'Link' })).toBeUndefined();
  await ui.unmount();
});

for (const pageUrl of [
  'http://example.com/page',
  'javascript:alert(1)',
  'https://exa mple.com',
  '',
]) {
  test(`a page address of "${pageUrl}" shows no link`, { options: { pageUrl } }, async ($, on) => {
    const { clock } = world(on, {});
    await start($, clock);
    const ui = await $.ui.mount({ ...PANE, surface: 'mobile' });
    expect(await ui.find({ type: 'Link' })).toBeUndefined();
    await ui.unmount();
  });
}

test(
  'an https page address shows one link',
  { options: { pageUrl: 'https://example.com/page' } },
  async ($, on) => {
    const { clock } = world(on, {});
    await start($, clock);
    const ui = await $.ui.mount({ ...PANE, surface: 'mobile' });
    const link = await ui.find({ type: 'Link' });
    expect(link?.props.href).toBe('https://example.com/page');
    expect(link?.props.label).toBe('Open the full dashboard');
    await ui.unmount();
  },
);

test('a second press during a read runs the command once', CONNECTED, async ($, on) => {
  const { clock, runs } = world(on, {});
  await start($, clock);
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' });
  await Promise.all([ui.press({ key: 'refresh' }), ui.press({ key: 'refresh' })]);
  expect(runs.length).toBe(2);
  await ui.unmount();
});

test(
  'a failed refresh and bad data keep the old numbers and say their age',
  CONNECTED,
  async ($, on) => {
    const answers: { stdout?: string; exitCode?: number } = {};
    const { clock } = world(on, answers);
    await start($, clock);
    const bad = [
      { exitCode: 1 },
      { stdout: 'oops' },
      { stdout: GOOD.replace('https://example.com/1', 'javascript:alert(1)') },
      { stdout: GOOD.replace('"working"', '"dancing"') },
      { stdout: GOOD.replace('"queue":[]', '"queue":{}') },
    ];
    for (const answer of bad) {
      Object.assign(answers, { stdout: undefined, exitCode: undefined }, answer);
      await clock.advance(5 * 60_000);
      for (const surface of SURFACES) {
        const ui = await $.ui.mount({ ...PANE, surface });
        expect(await has(ui, /Refresh failed, showing the last good numbers/)).toBe(true);
        expect(await has(ui, /Read \d+ min ago/)).toBe(true);
        expect(await has(ui, /Approve/)).toBe(true);
        await ui.unmount();
      }
    }
    Object.assign(answers, { stdout: undefined, exitCode: undefined });
    const ui = await $.ui.mount({ ...PANE, surface: 'mobile' });
    await ui.press({ key: 'refresh' });
    expect(await has(ui, /Refresh failed/)).toBe(false);
    await ui.unmount();
  },
);

test('a first read that fails says so with nothing drawn as true', CONNECTED, async ($, on) => {
  const { clock } = world(on, { exitCode: 2 });
  await start($, clock);
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' });
  expect(await has(ui, /No numbers yet/)).toBe(true);
  expect(await has(ui, /code 2/)).toBe(true);
  expect(await has(ui, /Nothing waits/)).toBe(false);
  await ui.unmount();
});

test(
  'the command from the options is run, away from the chat’s own folder',
  CONNECTED,
  async ($, on) => {
    const { clock, runs, cwds } = world(on, {});
    await start($, clock);
    expect(runs[0]).toEqual(['cat', '/x.json']);
    expect(String(cwds[0])).toMatch(/plugins\/factory-dashboard$/);
  },
);

test('it opens unasked only where the surface docks panes', async ($, on) => {
  const { opened } = world(on, {});
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e);
    return <Box />;
  });
  const band = { plugin: 'factory-dashboard', component: 'AbovePrompt', props: {} } as never;
  for (const [surface, isFullscreen] of [
    ['mobile', false],
    ['terminal', false],
    ['terminal', true],
  ] as const) {
    const ui = await $.ui.mount({
      ...(band as object),
      surface,
      viewport: { columns: 200, rows: 50, isFullscreen },
    } as never);
    expect(opened.length).toBe(isFullscreen ? 1 : 0);
    await ui.unmount();
  }
});
