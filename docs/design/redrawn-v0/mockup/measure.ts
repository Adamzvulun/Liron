/**
 * The page's layers and memory at an iPhone's size, in Chromium (ADR 0071's table).
 * Copy into scripts/ to run it (it imports the browser tests' fake backend), with a build made
 * with that backend's settings served somewhere:
 *   node --experimental-strip-types scripts/measure.ts <site address> / /settings /caravanserai
 * A path ending in "+8" has eight friends in the square: "/+8".
 */
import { chromium, type CDPSession } from '@playwright/test';
import { friendCard, signedIn } from '../tests/e2e/fake-supabase.ts';

type Layer = { width: number; height: number; drawsContent: boolean };
type Dump = {
  ph: string;
  name: string;
  pid: number;
  args: { name?: string; dumps?: { process_totals?: { private_footprint_bytes?: string } } };
};

const [site = '', ...paths] = process.argv.slice(2);
const DENSITY = 3;
const friends = [...'abcdefgh'].map((name, i) =>
  friendCard(`00000000-0000-0000-0000-00000000010${i}`, name),
);
const browser = await chromium.launch();

/** The page process's own memory, in MB. */
async function footprint(cdp: CDPSession) {
  const events: Dump[] = [];
  cdp.on('Tracing.dataCollected', (e) => events.push(...(e.value as unknown as Dump[])));
  await cdp.send('Tracing.start', {
    traceConfig: { includedCategories: ['disabled-by-default-memory-infra'] },
  });
  await cdp.send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' });
  const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
  await cdp.send('Tracing.end');
  await done;
  const pages = events.filter((e) => e.name === 'process_name' && e.args.name === 'Renderer');
  const sizes = events
    .filter((e) => e.ph === 'v' && pages.some((p) => p.pid === e.pid))
    .map((e) => parseInt(e.args.dumps?.process_totals?.private_footprint_bytes ?? '0', 16));
  return Math.round(Math.max(...sizes) / 1e6);
}

for (const path of paths) {
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: DENSITY,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await signedIn(page, [], [], null, [], {
    fellowship: { friends: path.endsWith('+8') ? friends : [] },
  });
  await page.goto(site + path.replace('+8', ''));
  await page.waitForTimeout(3000);
  // The layer list is only sent when it changes: listen after the page is up, then change it.
  const cdp = await context.newCDPSession(page);
  let layers: Layer[] = [];
  cdp.on('LayerTree.layerTreeDidChange', (e) => (layers = e.layers ?? layers));
  await cdp.send('LayerTree.enable');
  await page.evaluate(() => (document.body.style.outline = '1px solid red'));
  await page.waitForTimeout(900);
  const drawn = layers.filter((l) => l.drawsContent);
  const full = drawn.reduce((sum, l) => sum + l.width * l.height * DENSITY ** 2 * 4, 0);
  console.log({
    path,
    elements: await page.evaluate(() => document.querySelectorAll('*').length),
    layers: drawn.length,
    layersFullyPaintedMB: Math.round(full / 1e6),
    memoryMB: await footprint(await browser.newBrowserCDPSession()),
  });
  await context.close();
}
await browser.close();
