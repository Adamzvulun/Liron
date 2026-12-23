import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { expect, expectCrash, test } from './fixtures.ts';
import { NOT_REACHED, SCREENS_AND_STATES } from './screens.ts';
import {
  bigText,
  desktopOnly,
  listen,
  measure,
  settle,
  SIZES,
  sizeTo,
  type Finding,
} from './sweep-measure.ts';

// The full check's sweep (#979; docs/process/reviews/2026-12-21-full-check-plan.md, pass 1).
// Skipped unless SWEEP is set. SWEEP=1 takes a picture and writes a line for each screen at each
// size; SWEEP=report then checks that none is missing and sums the findings up. Findings never
// fail a run: a screen that can't be reached does. Parts: SWEEP_SCREENS (a regular expression on
// the name), SWEEP_SIZES (e.g. 320,1280,320x2) and Playwright's --shard.
const mode = process.env.SWEEP;
const OUT = 'reports/sweep'; // git ignores /reports/, and Playwright doesn't empty it
const only = new RegExp(process.env.SWEEP_SCREENS ?? '');
const wanted = process.env.SWEEP_SIZES?.split(',');
const screens = SCREENS_AND_STATES.filter((s) => only.test(s.name));
const sizes = SIZES.filter((s) => !wanted || wanted.includes(s.name));
const lineFile = (screen: string, size: string) => `${OUT}/lines/${screen}@${size}.json`;
const shotFile = (screen: string, size: string) => `${OUT}/shots/${screen}@${size}.png`;

interface Line {
  screen: string;
  size: string;
  findings: Finding[];
}

test.skip(!mode, 'the full check’s sweep: set SWEEP=1');
// eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures from this.
test.beforeEach(({}, info) => {
  test.skip(!desktopOnly(info), 'sets its own sizes');
});

test.describe('the sweep', () => {
  test.skip(mode !== '1', 'SWEEP=1 sweeps');
  for (const screen of screens)
    for (const size of sizes)
      test(`${screen.name}@${size.name}`, async ({ page }) => {
        test.setTimeout(90_000);
        expectCrash(); // a crash on a screen is a finding, not a failed sweep
        rmSync(lineFile(screen.name, size.name), { force: true });
        const console = listen(page);
        page.setDefaultTimeout(10_000); // a button that isn't there fails soon
        await sizeTo(page, size);
        await screen.open(page).catch(async (e: unknown) => {
          await page.screenshot({ path: `${OUT}/failed/${screen.name}@${size.name}.png` });
          throw e;
        });
        await settle(page);
        if (size.big) await bigText(page);
        await page.screenshot({
          path: shotFile(screen.name, size.name),
          fullPage: true,
          animations: 'disabled',
        });
        // Where the screen is broken on purpose, the requests that fail are the point.
        const broken = /-(failed|offline)$/.test(screen.name);
        const errors = console.filter(
          (f) => !(broken && f.what.startsWith('Failed to load resource')),
        );
        const findings = [...(await measure(page)), ...errors];
        const line: Line = { screen: screen.name, size: size.name, findings };
        mkdirSync(`${OUT}/lines`, { recursive: true });
        writeFileSync(lineFile(screen.name, size.name), `${JSON.stringify(line)}\n`);
      });
});

test('no screen is missing at any size, and the findings by kind', () => {
  test.skip(mode !== 'report', 'SWEEP=report sums up');
  const lines: Line[] = [];
  const missing: string[] = [];
  for (const screen of screens)
    for (const size of sizes) {
      try {
        readFileSync(shotFile(screen.name, size.name));
        lines.push(JSON.parse(readFileSync(lineFile(screen.name, size.name), 'utf8')) as Line);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
        missing.push(`${screen.name}@${size.name}`);
      }
    }
  // One row per kind and finding, with where it was seen.
  const kinds = new Map<string, Map<string, string[]>>();
  for (const l of lines)
    for (const f of l.findings) {
      const kind = kinds.get(f.kind) ?? new Map<string, string[]>();
      kinds.set(f.kind, kind);
      const at = `${l.screen}@${l.size}`;
      const seen = kind.get(f.what) ?? [];
      if (!seen.includes(at)) kind.set(f.what, [...seen, at]);
    }
  const summary = [
    `${lines.length} pictures and lines; ${missing.length} missing.`,
    `NOT REACHED, so not looked at:\n${NOT_REACHED.map((n) => `  - ${n}`).join('\n')}`,
    ...[...kinds]
      .sort()
      .map(([kind, rows]) =>
        [
          `\n## ${kind}: ${rows.size}`,
          ...[...rows]
            .sort((a, b) => b[1].length - a[1].length)
            .map(
              ([what, at]) =>
                `  - ${what} [${at.length}: ${at.slice(0, 4).join(', ')}${at.length > 4 ? ', …' : ''}]`,
            ),
        ].join('\n'),
      ),
  ].join('\n');
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/sweep.jsonl`, lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  writeFileSync(`${OUT}/summary.txt`, `${summary}\n`);
  console.log(summary);
  expect(missing).toEqual([]);
});

// The proof that the measurements catch what they are for.
const html = (body: string) =>
  `<!doctype html><html lang="en"><title>proof</title><style>body{margin:0;font:16px sans-serif}
  button{border:1px solid;padding:0;background:#fff;color:#000}</style><main><h1>Proof</h1>${body}</main>`;

test.describe('the sweep’s own measurements', () => {
  test.skip(mode !== '1', 'SWEEP=1 sweeps');

  test('report a wide box, a 10px button, a console error, a spill and a broken word', async ({
    page,
  }) => {
    const console = listen(page);
    await sizeTo(page, SIZES[0]!);
    await page.setContent(
      html(`<div style="width:900px;height:10px">wide</div>
        <button style="width:10px;height:10px" aria-label="tiny"></button>
        <button style="width:60px;white-space:nowrap">Unmistakably spilling</button>
        <p style="width:50px;overflow-wrap:anywhere">Extraordinary</p>
        <script>console.error('proof error')</script>`),
    );
    const findings = [...(await measure(page)), ...console];
    const of = (kind: Finding['kind']) =>
      findings.filter((f) => f.kind === kind).map((f) => f.what);
    expect(of('sideways').join()).toContain('wide');
    expect(of('small-target').join()).toContain('10×10');
    expect(of('console')).toEqual(['proof error']);
    expect(of('spill').join()).toContain('Unmistakably spilling');
    expect(of('broken-word').join()).toContain('Extraordinary');
  });

  test('report words on words, and text cut off', async ({ page }) => {
    await page.setContent(
      html(`<p style="margin:0">First words</p><p style="margin:-20px 0 0">Second words</p>
        <div style="width:40px;overflow:hidden;white-space:nowrap">Truncated sentence</div>`),
    );
    const findings = await measure(page);
    expect(findings.map((f) => f.kind).sort()).toEqual(['cut', 'overlap']);
  });

  test('report nothing on a clean page', async ({ page }) => {
    const console = listen(page);
    await sizeTo(page, SIZES[0]!);
    await page.setContent(
      html(`<p>Plain words that wrap between words, with a <a href="#x">link</a> in them.</p>
        <button style="min-width:44px;min-height:44px">Go on</button>`),
    );
    expect([...(await measure(page)), ...console]).toEqual([]);
  });
});
