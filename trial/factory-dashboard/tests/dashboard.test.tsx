import { expect, mock, test } from 'claude-code/testing'

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const PANE = {
  plugin: 'factory-dashboard',
  component: 'Pane',
  requestId: 'dashboard',
  props: { title: 'Dashboard', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

const GOOD = JSON.stringify({
  status: ['all green'],
  waiting: [{ title: 'Approve \u001b[31mthis', url: 'https://example.com/1' }],
  now: [{ name: 'Chat 1', state: 'working', doing: 'building', agents: [] }],
  queue: [],
  done: { perDay: [], latest: [] },
  cost: { total: 1, pieces: 1, windows: [], chats: [] },
  finish: { date: 'soon', history: [] },
})

// The engine beneath the plugin: a clock, the command, the usage reading.
function world(on: any, answers: { stdout?: string; exitCode?: number }, rateLimits: unknown[] = []) {
  const clock = mock.clock(on, { now: Date.UTC(2026, 0, 1, 12, 0) })
  const runs: string[][] = []
  const opened: string[] = []
  on('command.register', () => ({ value: { command: 'team-dashboard' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1 }, rateLimits } }))
  on('session.measure', (_: unknown, e: any) => ({ changed: e.changed }))
  on('ui.open', (_: unknown, e: any) => (opened.push(e.id), { value: { isPlaced: true } }))
  on('ui.log', () => ({ value: undefined }))
  on('process.run', (_: unknown, e: any) => {
    runs.push(e.argv)
    return { value: { exitCode: answers.exitCode ?? 0, stdout: answers.stdout ?? GOOD, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return { clock, runs, opened }
}

const start = async ($: any, clock: { advance: (ms: number) => Promise<void> }) => {
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  await clock.advance(0)
}
const has = async (ui: any, text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined

test('waiting items have links and a fold opens by press, on every surface', async ($, on) => {
  const { clock, runs } = world(on, {})
  await start($, clock)
  expect(runs[0]?.[1]).toMatch(/scripts\/numbers\.sh$/)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await has(ui, /Approve {1,2}\[31mthis/)).toBe(true)
    expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://example.com/1')
    expect(await has(ui, /All done/)).toBe(false)
    await ui.press({ key: 'queue' })
    expect(await has(ui, /All done/)).toBe(true)
    await ui.press({ key: 'queue' })
    expect(await has(ui, /All done/)).toBe(false)
    await ui.unmount()
  }
})

test('limits draw as bars, and no reading says so', async ($, on) => {
  const { clock } = world(on, {})
  await start($, clock)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'limits' })
    expect(await has(ui, /No reading yet/)).toBe(true)
    await ui.press({ key: 'limits' })
    await ui.unmount()
  }
  await $.session.measure({
    context: { window: 1 } as never,
    rateLimits: [{ kind: 'five_hour', percentUsed: 34.5, resetsAt: '2026-01-01T15:00:00Z' }, { kind: 'seven_day', percentUsed: 12 }],
    changed: ['rateLimits'],
  })
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'limits' })
    // Only the phone gets a Progress element; under the kit the rest get it drawn as rows.
    expect(await ui.find({ text: /5-hour limit 34.5% used/ })).toBeDefined()
    expect(await ui.find({ text: /Weekly limit 12% used/ })).toBeDefined()
    if (surface === 'mobile') expect((await ui.find({ type: 'Progress', text: /5-hour/ }))?.props.value).toBe(0.345)
    expect(await has(ui, /Resets Jan 1 15:00 UTC/)).toBe(true)
    expect(await has(ui, /Reset time unknown/)).toBe(true)
    await ui.press({ key: 'limits' })
    await ui.unmount()
  }
})

test('a failed refresh and bad data keep the old numbers and say their age', async ($, on) => {
  const answers: { stdout?: string; exitCode?: number } = {}
  const { clock } = world(on, answers)
  await start($, clock)
  const bad = [
    { exitCode: 1 },
    { stdout: 'oops' },
    { stdout: GOOD.replace('https://example.com/1', 'javascript:alert(1)') },
    { stdout: GOOD.replace('"working"', '"dancing"') },
    { stdout: GOOD.replace('"queue":[]', '"queue":{}') },
  ]
  for (const answer of bad) {
    Object.assign(answers, { stdout: undefined, exitCode: undefined }, answer)
    await clock.advance(5 * 60_000)
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      expect(await has(ui, /Refresh failed, these numbers are \d+ min old/)).toBe(true)
      expect(await has(ui, /Read at Jan 1 12:00 UTC/)).toBe(true)
      expect(await has(ui, /Approve/)).toBe(true)
      await ui.unmount()
    }
  }
  Object.assign(answers, { stdout: undefined, exitCode: undefined })
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
  await ui.press({ key: 'refresh' })
  expect(await has(ui, /Refresh failed/)).toBe(false)
  await ui.unmount()
})

test('a first read that fails says so with nothing drawn as true', async ($, on) => {
  const { clock } = world(on, { exitCode: 2 })
  await start($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
  expect(await has(ui, /No numbers yet/)).toBe(true)
  expect(await has(ui, /code 2/)).toBe(true)
  expect(await has(ui, /Nothing waits/)).toBe(false)
  await ui.unmount()
})

test('the command from the options is run', { options: { command: ['cat', '/x.json'] } }, async ($, on) => {
  const { clock, runs } = world(on, {})
  await start($, clock)
  expect(runs[0]).toEqual(['cat', '/x.json'])
})

test('it opens unasked only where the surface docks panes', async ($, on) => {
  const { opened } = world(on, {})
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  const band = { plugin: 'factory-dashboard', component: 'AbovePrompt', props: {} } as never
  for (const [surface, isFullscreen] of [['mobile', false], ['terminal', false], ['terminal', true]] as const) {
    const ui = await $.ui.mount({ ...(band as object), surface, viewport: { columns: 200, rows: 50, isFullscreen } } as never)
    expect(opened.length).toBe(isFullscreen ? 1 : 0)
    await ui.unmount()
  }
})
