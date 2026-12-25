import { atom, read, update } from 'claude-code';
import type { EngineInterface, Register } from 'claude-code';

import type { FactoryDashboardLimits } from '../types';

const PANE = 'dashboard';
const TITLE = 'Dashboard';

const limits = atom(
  { plugin: 'factory-dashboard', key: 'limits' } as const,
  { windows: [], readAt: null } as FactoryDashboardLimits,
);
// Written each minute, so the pane redraws and its "ago" and "in" stay true.
const tick = atom({ plugin: 'factory-dashboard', key: 'tick' } as const, 0);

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
  { kind: 'five_hour', name: 'Five-hour limit' },
  { kind: 'seven_day', name: 'Weekly limit' },
];

// The engine follows `$` only into functions declared at the top of the file.
async function readLimits($: EngineInterface) {
  try {
    const { rateLimits } = await $.session.usage();
    if (rateLimits.length === 0) return;
    // A poll can't tell how old the figures are: changed ones get no read time.
    await update($, limits, (last) =>
      JSON.stringify(last.windows) === JSON.stringify(rateLimits)
        ? last
        : { windows: rateLimits, readAt: null },
    );
  } catch (error) {
    $.ui.log(`limits not read: ${String(error)}`, { to: 'debug' });
  }
}

export const register: Register = (on) => {
  let openedUnasked = false;

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'team-dashboard',
      description: 'Show your five-hour and weekly limits',
    });
    $.clock.every(60_000, async () => {
      await readLimits($);
      await update($, tick, (n) => n + 1);
    });
    // From a timer, so the read never holds up the first prompt.
    $.clock.after(0, () => readLimits($));
    return next(e);
  });

  on('command.run', { command: 'team-dashboard' }, async ($) => {
    const opened = await $.ui.open({ id: PANE, title: TITLE });
    void readLimits($);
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

  // Only a measurement says when the figures were read.
  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      const readAt = await $.clock.now();
      await update($, limits, () => ({ windows: e.rateLimits, readAt }));
    }
    return next(e);
  });

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Progress } = $.ui.resolve(e);
    const reading = await read($, limits);
    await read($, tick);
    const now = await $.clock.now();

    const windows = WINDOWS.map((w) => ({
      ...w,
      got: reading.windows.find((r) => r.kind === w.kind),
    }));

    return (
      <Box flexDirection="column">
        {windows.every((w) => w.got === undefined) ? (
          <Text dimColor>No reading yet. It arrives with the first reply on a subscription.</Text>
        ) : (
          <Box flexDirection="column">
            {windows.map(({ name, got }) => {
              if (got === undefined) return <Text dimColor>{name}: no reading</Text>;
              const resets = got.resetsAt ? Date.parse(got.resetsAt) : NaN;
              if (resets <= now) {
                return (
                  <Text dimColor>
                    {name}: reset {ago(now - resets)}. No newer reading yet.
                  </Text>
                );
              }
              const percent = Math.round(got.percentUsed);
              return (
                <Box flexDirection="column">
                  <Progress
                    label={name}
                    value={Math.min(percent, 100)}
                    max={100}
                    valueText={`${percent}% used`}
                  />
                  <Text dimColor>
                    {Number.isNaN(resets) ? 'Reset time unknown' : `Resets ${until(resets - now)}`}
                  </Text>
                </Box>
              );
            })}
            <Text dimColor>
              {reading.readAt === null ? 'Read time unknown' : `Read ${ago(now - reading.readAt)}`}
            </Text>
          </Box>
        )}
        <Button key="refresh" onPress={() => readLimits($)}>
          Refresh
        </Button>
      </Box>
    );
  });
};
