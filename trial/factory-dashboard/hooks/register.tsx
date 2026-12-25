import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { FactoryDashboardLimit, FactoryDashboardNumbers } from '../types'
import { parseNumbers } from './shape'

const PANE = 'dashboard'
const TITLE = 'Dashboard'

const numbers = atom(
  { plugin: 'factory-dashboard', key: 'numbers' } as const,
  { data: null, readAt: null, error: null } as FactoryDashboardNumbers,
  { shape: 'numbers-1' },
)
const limits = atom({ plugin: 'factory-dashboard', key: 'limits' } as const, [] as FactoryDashboardLimit[])
// Which sections the person opened or closed; the rest keep their default.
const open = atom({ plugin: 'factory-dashboard', key: 'open' } as const, {} as Record<string, boolean>)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const two = (n: number) => String(n).padStart(2, '0')
const stamp = (ms: number) => {
  const d = new Date(ms)
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`
}
const age = (ms: number) => {
  const min = Math.max(0, Math.floor(ms / 60_000))
  return min < 1 ? 'under a minute old' : min < 120 ? `${min} min old` : `${Math.floor(min / 60)} h old`
}
const LIMIT_NAMES: Record<string, string> = { five_hour: '5-hour limit', seven_day: 'Weekly limit', spend_limit: 'Spend limit' }
const SHORT_NAMES: Record<string, string> = { five_hour: '5 h', seven_day: 'week', spend_limit: 'spend' }

// The engine follows `$` only into functions declared at the top of the file.
let running: Promise<void> | undefined

async function readLimits($: EngineInterface) {
  try {
    const { rateLimits } = await $.session.usage()
    if (rateLimits.length > 0) await update($, limits, () => rateLimits)
  } catch (error) {
    $.ui.log(`limits not read: ${String(error)}`, { to: 'debug' })
  }
}

async function load($: EngineInterface, argv: readonly string[]) {
  await readLimits($)
  try {
    const command = argv.length > 0 ? [...argv] : ['sh', `${$.plugin.root}/scripts/numbers.sh`]
    const ran = await $.process.run(command, { timeoutMs: 20_000 })
    if (ran.exitCode !== 0) throw new Error(`the command ended with code ${ran.exitCode}`)
    if (ran.isStdoutTruncated) throw new Error('the answer is too long')
    const data = parseNumbers(ran.stdout)
    const readAt = await $.clock.now()
    await update($, numbers, () => ({ data, readAt, error: null }))
    $.ui.log(`numbers read: ${data.waiting.length} waiting, ${data.queue.length} in line`, { to: 'debug' })
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)
    $.ui.log(`refresh failed: ${why}`, { to: 'debug' })
    // The last good numbers stay; only the note changes.
    await update($, numbers, last => ({ ...last, error: why.slice(0, 200) }))
  }
}

// A second press or a timer during a read joins it, so the command runs once.
function refresh($: EngineInterface, argv: readonly string[]) {
  return (running ??= load($, argv).finally(() => {
    running = undefined
  }))
}

export const register: Register = (on, options) => {
  const argv = (options.command as readonly string[] | undefined) ?? []
  const minutes = Math.max(1, Number(options.refreshMinutes) || 5)
  let openedUnasked = false

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'team-dashboard', description: 'Show the dashboard of the team’s work' })
    $.clock.every(minutes * 60_000, () => refresh($, argv))
    // From a timer, so a slow command never holds up the first prompt.
    $.clock.after(0, () => refresh($, argv))
    return next(e)
  })

  on('command.run', { command: 'team-dashboard' }, async $ => {
    const opened = await $.ui.open({ id: PANE, title: TITLE })
    void refresh($, argv)
    return { text: opened.isPlaced ? 'Dashboard opened.' : `Dashboard is waiting to be shown: ${opened.reason}` }
  })

  // Only a render says whether the surface docks panes; open unasked there alone.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!openedUnasked && e.viewport?.isFullscreen === true) {
      openedUnasked = true
      void $.ui.open({ id: PANE, title: TITLE })
    }
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await update($, limits, () => e.rateLimits)
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Link, Progress } = $.ui.resolve(e)
    const { data, readAt, error } = await read($, numbers)
    const windows = await read($, limits)
    const chosen = await read($, open)
    const now = await $.clock.now()

    // The first two sections start open, so a phone shows them without a scroll of the rest.
    const section = (id: string, title: string, summary: string, isDefaultOpen: boolean, body: () => unknown) => {
      const isOpen = chosen[id] ?? isDefaultOpen
      return (
        <Box flexDirection="column" marginTop={1}>
          <Button key={id} plain onPress={() => update($, open, o => ({ ...o, [id]: !(o[id] ?? isDefaultOpen) }))}>
            {`${isOpen ? '▾' : '▸'} ${title}${summary ? ` · ${summary}` : ''}`}
          </Button>
          {isOpen ? (body() as never) : null}
        </Box>
      )
    }

    const limitSection = section(
      'limits',
      'Limits',
      windows.map(w => `${SHORT_NAMES[w.kind] ?? w.kind} ${Math.round(w.percentUsed)}%`).join(', ') || 'no reading yet',
      false,
      () =>
        windows.length === 0 ? (
          <Text dimColor>No reading yet. It arrives with the first reply on a subscription.</Text>
        ) : (
          windows.map(w => {
            const resets = w.resetsAt ? Date.parse(w.resetsAt) : NaN
            return (
              <Box flexDirection="column">
                <Progress label={LIMIT_NAMES[w.kind] ?? w.kind} value={w.percentUsed} max={100} valueText={`${w.percentUsed}% used`} />
                <Text dimColor>
                  {Number.isNaN(resets)
                    ? 'Reset time unknown'
                    : resets <= now
                      ? `Reset ${stamp(resets)}, after this reading`
                      : `Resets ${stamp(resets)}`}
                </Text>
              </Box>
            )
          })
        ),
    )

    return (
      <Box flexDirection="column">
        <Text bold>{readAt === null ? 'No numbers yet' : `Read at ${stamp(readAt)}`}</Text>
        {error !== null && (
          <Text color="warning">
            {readAt === null ? `Refresh failed: ${error}` : `Refresh failed, these numbers are ${age(now - readAt)}: ${error}`}
          </Text>
        )}
        <Button key="refresh" onPress={() => refresh($, argv)}>Refresh</Button>

        {data === null ? (
          limitSection
        ) : (
          <Box flexDirection="column">
            {section('waiting', 'Waiting for you', String(data.waiting.length), true, () =>
              data.waiting.length === 0 ? (
                <Text dimColor>Nothing waits for you.</Text>
              ) : (
                data.waiting.map(item => (
                  <Box flexDirection="column">
                    <Text>• {item.title}</Text>
                    <Box marginLeft={2}>
                      <Link href={item.url} label="Open ↗" />
                    </Box>
                  </Box>
                ))
              ),
            )}
            {section('now', 'Now', `${data.now.filter(c => c.state === 'working').length} working`, true, () => (
              <Box flexDirection="column">
                {data.status.map(line => (
                  <Text dimColor>{line}</Text>
                ))}
                {data.now.length === 0 && <Text dimColor>No chats.</Text>}
                {data.now.map(chat => (
                  <Box flexDirection="column">
                    <Text bold={chat.state === 'working'}>
                      {chat.name}: {chat.state}
                    </Text>
                    {chat.doing !== '' && <Text dimColor>{chat.doing}</Text>}
                    {chat.agents.map(a => (
                      <Box marginLeft={2}>
                        <Text>
                          {a.name}: {a.state}. {a.doing}
                        </Text>
                      </Box>
                    ))}
                  </Box>
                ))}
              </Box>
            ))}
            {limitSection}
            {section('queue', 'To do, in order', String(data.queue.length), false, () =>
              data.queue.length === 0 ? (
                <Text dimColor>All done.</Text>
              ) : (
                data.queue.map((item, i) => (
                  <Box flexDirection="column">
                    <Text>
                      {i + 1}. {item.title}
                    </Text>
                    {item.url !== undefined && (
                      <Box marginLeft={3}>
                        <Link href={item.url} label="Open ↗" />
                      </Box>
                    )}
                  </Box>
                ))
              ),
            )}
            {section('done', 'Done', data.done.perDay.at(-1) ? `${data.done.perDay.at(-1)!.count} on ${data.done.perDay.at(-1)!.day}` : '', false, () => (
              <Box flexDirection="column">
                {data.done.perDay.map(d => (
                  <Text>
                    {d.day}: {d.count}
                  </Text>
                ))}
                <Text bold>Latest</Text>
                {data.done.latest.length === 0 && <Text dimColor>Nothing yet.</Text>}
                {data.done.latest.map(d => (
                  <Text>
                    <Text dimColor>{d.at}</Text> {d.title}
                  </Text>
                ))}
              </Box>
            ))}
            {section('cost', 'Cost at list prices', `$${data.cost.total}, not the bill`, false, () => (
              <Box flexDirection="column">
                <Text dimColor>What the use would cost at API list prices. It is not the bill.</Text>
                <Text>
                  ${data.cost.total} for {data.cost.pieces} pieces
                </Text>
                {data.cost.windows.map(w => (
                  <Text>
                    {w.window} · ${w.dollars} · {w.pieces} pieces
                  </Text>
                ))}
                <Text bold>By chat</Text>
                {data.cost.chats.map(c => (
                  <Text>
                    {c.name} · ${c.dollars}
                  </Text>
                ))}
              </Box>
            ))}
            {section('finish', 'Finish date', data.finish.date, false, () => (
              <Box flexDirection="column">
                <Text bold>{data.finish.date}</Text>
                {data.finish.history.length > 0 && <Text dimColor>How it moved:</Text>}
                {data.finish.history.map(h => (
                  <Text>
                    {h.when}: {h.said}
                  </Text>
                ))}
              </Box>
            ))}
          </Box>
        )}
      </Box>
    )
  })
}
