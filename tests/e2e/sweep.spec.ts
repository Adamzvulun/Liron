import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { expect, expectCrash, test } from './fixtures.ts';
import { NOT_REACHED, SCREENS_AND_STATES } from './screens.ts';
import {
  desktopOnly,
  listen,
  measure,
  picture,
  proofPage as html,
  samePointer,
  settle,
  SIZES,
  sizeTo,
  SMALLEST,
  type Finding,
} from './sweep-measure.ts';

// The full check's sweep (#979; docs/process/reviews/2026-12-21-full-check-plan.md, pass 1).
// Skipped unless SWEEP is set. SWEEP=1 takes a picture and writes a line for each screen at each
// size; SWEEP=report then checks that none is missing and sums the findings up. Findings never
// fail a run: a screen that can't be reached does. Parts: SWEEP_SCREENS (a regular expression on
// the name), SWEEP_SIZES (e.g. 320,1280,zoom) and Playwright's --shard.
const mode = process.env.SWEEP;
const OUT = 'reports/sweep'; // git ignores /reports/, and Playwright doesn't empty it
const only = new RegExp(process.env.SWEEP_SCREENS ?? '');
const wanted = process.env.SWEEP_SIZES?.split(',');
const screens = SCREENS_AND_STATES.filter((s) => only.test(s.name));
const sizes = SIZES.filter((s) => !wanted || wanted.includes(s.name));
const lineFile = (screen: string, size: string) => `${OUT}/lines/${screen}@${size}.json`;
const shotFile = (screen: string, size: string) => `${OUT}/shots/${screen}@${size}.png`;

// A part that matches nothing would otherwise report "none missing".
if (mode) {
  const unknown = wanted?.filter((w) => !SIZES.some((s) => s.name === w)) ?? [];
  if (unknown.length) throw new Error(`SWEEP_SIZES: no size named ${unknown.join(', ')}`);
  if (!screens.length) throw new Error('SWEEP_SCREENS matches no screen');
}
// Each line says which commit it is of, so an old one is never counted as this one's.
const commit = mode ? execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim() : '';

interface Line {
  commit: string;
  screen: string;
  size: string;
  findings: Finding[];
}

// Without SWEEP no test is declared at all: skipped ones would still take places in CI's shards.
// eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures from this.
test.beforeEach(({}, info) => {
  test.skip(!desktopOnly(info), 'sets its own sizes');
});

// One group per size: touch is set when the browser window opens.
if (mode === '1')
  for (const size of sizes)
    test.describe(`the sweep ${size.name}`, () => {
      test.use(size.use);
      for (const screen of screens)
        test(`${screen.name}@${size.name}`, async ({ page }) => {
          test.setTimeout(90_000);
          expectCrash(); // a crash on a screen is a finding, not a failed sweep
          rmSync(lineFile(screen.name, size.name), { force: true });
          const shot = shotFile(screen.name, size.name);
          rmSync(shot, { force: true });
          for (const part of ['-first.png', '-end.png'])
            rmSync(shot.replace(/\.png$/, part), { force: true });
          const console = listen(page);
          page.setDefaultTimeout(10_000); // a button that isn't there fails soon
          await sizeTo(page, size);
          await screen.open(page).catch(async (e: unknown) => {
            await page.screenshot({ path: `${OUT}/failed/${screen.name}@${size.name}.png` });
            throw e;
          });
          await settle(page);
          await samePointer(page, size);
          await picture(page, size, shot);
          // Where the screen is broken on purpose, the requests that fail are the point.
          const broken = /-(failed|offline)$/.test(screen.name);
          const errors = console.filter(
            (f) => !(broken && f.what.startsWith('Failed to load resource')),
          );
          await samePointer(page, size);
          const findings = [...(await measure(page)), ...errors];
          const line: Line = { commit, screen: screen.name, size: size.name, findings };
          mkdirSync(`${OUT}/lines`, { recursive: true });
          writeFileSync(lineFile(screen.name, size.name), `${JSON.stringify(line)}\n`);
        });
    });

if (mode === 'report')
  test('no screen is missing at any size, and the findings by kind', () => {
    const lines: Line[] = [];
    const missing: string[] = [];
    for (const screen of screens)
      for (const size of sizes) {
        const id = `${screen.name}@${size.name}`;
        if (!existsSync(shotFile(screen.name, size.name))) missing.push(id);
        else if (!existsSync(lineFile(screen.name, size.name))) missing.push(id);
        else {
          const line = JSON.parse(readFileSync(lineFile(screen.name, size.name), 'utf8')) as Line;
          if (line.commit === commit) lines.push(line);
          else missing.push(`${id} (of another commit)`);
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
if (mode === '1')
  test.describe('the sweep’s own measurements', () => {
    test.use(SMALLEST.use); // the sweep's phone, so the measurements are proven with touch on

    test('report a wide box, a 10px button, a console error, a spill and a broken word', async ({
      page,
    }) => {
      const console = listen(page);
      await sizeTo(page, SMALLEST);
      await page.setContent(
        html(`<div style="width:900px;height:10px">wide</div>
        <button style="width:10px;height:10px" aria-label="tiny"></button>
        <button style="width:60px;white-space:nowrap">Unmistakably spilling</button>
        <p style="width:50px;overflow-wrap:anywhere">Extraordinary</p>
        <label style="display:block;width:16px;height:16px"><input type="radio"
          aria-label="hidden choice" style="position:absolute;opacity:0"></label>
        <p><a href="#a">Aa</a> <a href="#b">Bb</a></p>
        <script>console.error('proof error')</script>`),
      );
      const findings = [...(await measure(page)), ...console];
      const of = (kind: Finding['kind']) =>
        findings.filter((f) => f.kind === kind).map((f) => f.what);
      expect(of('sideways').join()).toContain('wide');
      expect(of('small-target').join()).toContain('10×10');
      expect(of('small-target').join()).toContain('hidden choice');
      expect(of('small-target').join()).toContain('“Bb”');
      expect(of('console')).toEqual(['proof error']);
      expect(of('spill').join()).toContain('Unmistakably spilling');
      expect(of('broken-word').join()).toContain('Extraordinary');
    });

    test('report a second line below a box of one line', async ({ page }) => {
      await page.setContent(
        html(
          `<div style="height:20px;line-height:20px;overflow:hidden">Seen line<br>Lost line</div>`,
        ),
      );
      expect(await measure(page)).toEqual([{ kind: 'cut', what: expect.stringContaining('Lost') }]);
    });

    test('report words on words, and text cut off', async ({ page }) => {
      await page.setContent(
        html(`<p style="margin:0">First words</p><p style="margin:-20px 0 0">Second words</p>
        <div style="width:40px;overflow:hidden;white-space:nowrap">Truncated sentence</div>`),
      );
      const findings = await measure(page);
      expect(findings.map((f) => f.kind).sort()).toEqual(['cut', 'overlap']);
    });

    test('keep a phone a phone on a tall page, and fail once it is not', async ({ page }, info) => {
      await sizeTo(page, SMALLEST);
      await page.setContent(html('<div style="height:2000px">tall</div>'));
      const shot = info.outputPath('tall.png');
      await picture(page, SMALLEST, shot);
      await samePointer(page, SMALLEST);
      expect(readFileSync(shot).readUInt32BE(20)).toBeGreaterThan(2000); // the PNG's height
      // What the guard is for: a page that has lost its touch emulation. Lost by hand, as not every
      // Chromium loses it on a capture.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await expect(samePointer(page, SMALLEST)).rejects.toThrow('pointer');
    });

    test('report nothing on a clean page', async ({ page }) => {
      const console = listen(page);
      await sizeTo(page, SMALLEST);
      await page.setContent(
        html(`<p>Plain words that wrap between words, with a <a href="#x">link</a> in them.</p>
        <button style="min-width:44px;min-height:44px">Go on</button>
        <div style="transform:rotate(-0.5deg)"><div style="position:absolute;left:-10000px;width:1px;
          height:1px;overflow:hidden"><label for="trap">Website</label><input id="trap"></div></div>`),
      );
      expect([...(await measure(page)), ...console]).toEqual([]);
    });
  });
