import { atom, read, update } from 'claude-code';
import type { EngineInterface, Register } from 'claude-code';

import type { FactoryDashboardLimits, FactoryDashboardNumbers } from '../types';
import { isHttps, parseNumbers } from './shape';

const PANE = 'dashboard';
const TITLE = 'Dashboard';

const numbers = atom(
  { plugin: 'factory-dashboard', key: 'numbers' } as const,
  { data: null, readAt: null, error: null } as FactoryDashboardNumbers,
  { shape: 'numbers-1' },
);
const limits = atom(
  { plugin: 'factory-dashboard', key: 'limits' } as const,
  {
    windows: [],
    readAt: null,
  } as FactoryDashboardLimits,
);
// Written each minute, so the pane redraws and its "ago" and "in" stay true.
const tick = atom({ plugin: 'factory-dashboard', key: 'tick' } as const, 0);
// Which sections the person opened or closed; the rest keep their default.
const open = atom(
  { plugin: 'factory-dashboard', key: 'open' } as const,
  {} as Record<string, boolean>,
);

const span = (ms: number) => {
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min} min`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ${min % 60} min`;
  return `${Math.floor(min / 1440)} d ${Math.floor((min % 1440) / 60)} h`;
};
const ago = (ms: number) => (ms < 60_000 ? 'just now' : `${span(ms)} ago`);
const until = (ms: number) => (ms < 60_000 ? 'in under a minute' : `in ${span(ms)}`);
// Only these two are shown; any other window the session reports is left out.
const WINDOWS = [
  { kind: 'five_hour', name: 'Five-hour limit', short: '5 h' },
  { kind: 'seven_day', name: 'Weekly limit', short: 'week' },
];

// The engine follows `$` only into functions declared at the top of the file.
let running: Promise<void> | undefined;

async function readLimits($: EngineInterface) {
  try {
    const { rateLimits } = await $.session.usage();
    if (rateLimits.length === 0) return;
    const now = await $.clock.now();
    // The same figures again are no new reading, so their time stays.
    await update($, limits, (last) =>
      JSON.stringify(last.windows) === JSON.stringify(rateLimits)
        ? last
        : { windows: rateLimits, readAt: now },
    );
  } catch (error) {
    $.ui.log(`limits not read: ${String(error)}`, { to: 'debug' });
  }
}

async function load($: EngineInterface, argv: readonly string[]) {
  await readLimits($);
  if (argv.length === 0) return;
  try {
    // Run from the plugin's own folder: a relative path must never reach into the chat's repository.
    const ran = await $.process.run([...argv], { cwd: $.plugin.root, timeoutMs: 20_000 });
    if (ran.exitCode !== 0) throw new Error(`the command ended with code ${ran.exitCode}`);
    if (ran.isStdoutTruncated) throw new Error('the answer is too long');
    const data = parseNumbers(ran.stdout);
    const readAt = await $.clock.now();
    await update($, numbers, () => ({ data, readAt, error: null }));
    $.ui.log(`numbers read: ${data.waiting.length} waiting, ${data.queue.length} in line`, {
      to: 'debug',
    });
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    $.ui.log(`refresh failed: ${why}`, { to: 'debug' });
    // The last good numbers stay; only the note changes.
    await update($, numbers, (last) => ({ ...last, error: why.slice(0, 200) }));
  }
}

// A second press or a timer during a read joins it, so the command runs once.
function refresh($: EngineInterface, argv: readonly string[]) {
  return (running ??= load($, argv).finally(() => {
    running = undefined;
  }));
}

export const register: Register = (on, options) => {
  const argv = (options.command as readonly string[] | undefined) ?? [];
  const minutes = Math.max(1, Number(options.refreshMinutes) || 5);
  const pageUrl = isHttps(options.pageUrl) ? options.pageUrl : null;
  let openedUnasked = false;

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'team-dashboard',
      description: 'Show the dashboard of the team’s work',
    });
    if (argv.length > 0) $.clock.every(minutes * 60_000, () => refresh($, argv));
    $.clock.every(60_000, async () => {
      await readLimits($);
      await update($, tick, (n) => n + 1);
    });
    // From a timer, so a slow command never holds up the first prompt.
    $.clock.after(0, () => refresh($, argv));
    return next(e);
  });

  on('command.run', { command: 'team-dashboard' }, async ($) => {
    const opened = await $.ui.open({ id: PANE, title: TITLE });
    void refresh($, argv);
    return {
      text: opened.isPlaced
        ? 'Dashboard opened.'
        : `Dashboard is waiting to be shown: ${opened.reason}`,
    };
  });

  // Only a render says whether the surface docks panes; open unasked there alone.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!openedUnasked && e.viewport?.isFullscreen === true) {
      openedUnasked = true;
      void $.ui.open({ id: PANE, title: TITLE });
    }
    return next(e);
  });

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      const readAt = await $.clock.now();
      await update($, limits, () => ({ windows: e.rateLimits, readAt }));
    }
    return next(e);
  });

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Link, Progress } = $.ui.resolve(e);
    const { data, readAt, error } = await read($, numbers);
    const reading = await read($, limits);
    await read($, tick);
    const chosen = await read($, open);
    const now = await $.clock.now();

    // The first two sections start open, so a phone shows them without a scroll of the rest.
    const section = (
      id: string,
      title: string,
      summary: string,
      isDefaultOpen: boolean,
      body: () => unknown,
    ) => {
      const isOpen = chosen[id] ?? isDefaultOpen;
      return (
        <Box flexDirection="column" marginTop={1}>
          <Button
            key={id}
            plain
            onPress={() => update($, open, (o) => ({ ...o, [id]: !(o[id] ?? isDefaultOpen) }))}
          >
            {`${isOpen ? '▾' : '▸'} ${title}${summary ? ` · ${summary}` : ''}`}
          </Button>
          {isOpen ? (body() as never) : null}
        </Box>
      );
    };

    const windows = WINDOWS.flatMap((w) => {
      const got = reading.windows.find((r) => r.kind === w.kind);
      if (got === undefined) return [];
      const resets = got.resetsAt ? Date.parse(got.resetsAt) : NaN;
      return [{ ...w, percent: Math.round(got.percentUsed), resets, isPast: resets <= now }];
    });

    const limitSection = section(
      'limits',
      'Limits',
      windows
        .filter((w) => !w.isPast)
        .map((w) => `${w.short} ${w.percent}%`)
        .join(', ') || 'no current reading',
      argv.length === 0,
      () =>
        windows.length === 0 ? (
          <Text dimColor>No reading yet. It arrives with the first reply on a subscription.</Text>
        ) : (
          <Box flexDirection="column">
            {windows.map((w) =>
              w.isPast ? (
                <Text dimColor>
                  {w.name}: reset {ago(now - w.resets)}. No newer reading yet.
                </Text>
              ) : (
                <Box flexDirection="column">
                  <Progress
                    label={w.name}
                    value={w.percent}
                    max={100}
                    valueText={`${w.percent}% used`}
                  />
                  <Text dimColor>
                    {Number.isNaN(w.resets)
                      ? 'Reset time unknown'
                      : `Resets ${until(w.resets - now)}`}
                  </Text>
                </Box>
              ),
            )}
            {reading.readAt !== null && <Text dimColor>Read {ago(now - reading.readAt)}</Text>}
          </Box>
        ),
    );

    const lastDay = data?.done.perDay.at(-1);

    return (
      <Box flexDirection="column">
        {argv.length > 0 && (
          <Text bold>{readAt === null ? 'No numbers yet' : `Read ${ago(now - readAt)}`}</Text>
        )}
        {error !== null && (
          <Text color="warning">
            {readAt === null
              ? `Refresh failed: ${error}`
              : `Refresh failed, showing the last good numbers: ${error}`}
          </Text>
        )}
        {argv.length === 0 && <Text>This project’s numbers aren’t connected yet.</Text>}
        {pageUrl !== null && <Link href={pageUrl} label="Open the full dashboard" />}
        <Button key="refresh" onPress={() => refresh($, argv)}>
          Refresh
        </Button>

        {data === null || argv.length === 0 ? (
          limitSection
        ) : (
          <Box flexDirection="column">
            {section('waiting', 'Waiting for you', String(data.waiting.length), true, () =>
              data.waiting.length === 0 ? (
                <Text dimColor>Nothing waits for you.</Text>
              ) : (
                data.waiting.map((item) => (
                  <Box flexDirection="column">
                    <Text>• {item.title}</Text>
                    <Box marginLeft={2}>
                      <Link href={item.url} label="Open ↗" />
                    </Box>
                  </Box>
                ))
              ),
            )}
            {section(
              'now',
              'Now',
              `${data.now.filter((c) => c.state === 'working').length} working`,
              true,
              () => (
                <Box flexDirection="column">
                  {data.status.map((line) => (
                    <Text dimColor>{line}</Text>
                  ))}
                  {data.now.length === 0 && <Text dimColor>No chats.</Text>}
                  {data.now.map((chat) => (
                    <Box flexDirection="column">
                      <Text bold={chat.state === 'working'}>
                        {chat.name}: {chat.state}
                      </Text>
                      {chat.doing !== '' && <Text dimColor>{chat.doing}</Text>}
                      {chat.agents.map((a) => (
                        <Box marginLeft={2}>
                          <Text>
                            {a.name}: {a.state}. {a.doing}
                          </Text>
                        </Box>
                      ))}
                    </Box>
                  ))}
                </Box>
              ),
            )}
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
            {section(
              'done',
              'Done',
              lastDay ? `${lastDay.count} on ${lastDay.day}` : '',
              false,
              () => (
                <Box flexDirection="column">
                  {data.done.perDay.map((d) => (
                    <Text>
                      {d.day}: {d.count}
                    </Text>
                  ))}
                  <Text bold>Latest</Text>
                  {data.done.latest.length === 0 && <Text dimColor>Nothing yet.</Text>}
                  {data.done.latest.map((d) => (
                    <Text>
                      <Text dimColor>{d.at}</Text> {d.title}
                    </Text>
                  ))}
                </Box>
              ),
            )}
            {section('finish', 'Finish date', data.finish.date, false, () => (
              <Box flexDirection="column">
                <Text bold>{data.finish.date}</Text>
                {data.finish.history.length > 0 && <Text dimColor>How it moved:</Text>}
                {data.finish.history.map((h) => (
                  <Text>
                    {h.when}: {h.said}
                  </Text>
                ))}
              </Box>
            ))}
          </Box>
        )}
      </Box>
    );
  });
};
