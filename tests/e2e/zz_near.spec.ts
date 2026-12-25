import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { friendCard } from './fake-supabase.ts';
import { player } from './square.ts';
import { REGULARS } from '../../src/subjects/arabic/questline.ts';
import { ARABIC_ROAD } from '../../src/subjects/arabic/road.ts';
import { MORSE_ROAD } from '../../src/subjects/morse/road.ts';
function stepLines() {
  const lines = [...ARABIC_ROAD, ...MORSE_ROAD].map((step) => step.invite);
  // Who is said by name alone (arabic/road.ts).
  const names = REGULARS.map((r) => r.who.split(',')[0] as string);
  const who = names.sort((a, b) => b.length - a.length)[0] as string;
  const written = ['arabic', 'morse'].flatMap((subject) =>
    [
      ...readFileSync(`src/subjects/${subject}/road.ts`, 'utf8').matchAll(
        /(['`])(Tonight:.*?|This account.*?)\1/g,
      ),
    ].map((m) => String(m[2])),
  );
  // One written another way would drop out unmeasured: count them when a road gains a line.
  expect(written).toHaveLength(26);
  return lines.concat(
    written.map((line) =>
      line
        .replace('${who}', who)
        .replace('${n}', '9,999 reviews are')
        // A speed has two digits; any other number is a count.
        .replace(/\$\{(topSpeed|rung|Math)\b.*?\}/g, '99')
        .replace(/\$\{.*?\}/g, '9,999'),
    ),
  );
}


const sizes: [number, number][] = [];
const steps = (a: number, b: number, by: number) => [...Array.from({ length: Math.ceil((b - a) / by) }, (_, i) => a + i * by), b];
if (process.env.SWEEP === 'near') {
  for (const h of [501, 511, 521, 531, 540, 541]) for (let w = 700; w <= 740; w += 2) sizes.push([w, h]);
} else if (process.env.SWEEP === 'side') {
  for (const h of steps(320, 500, 20)) for (const w of steps(568, 1200, 40)) if (w >= h) sizes.push([w, h]);
  for (const h of steps(320, 500, 30)) for (const r of [3.5, 4, 5]) sizes.push([Math.ceil(h * r), h]);
} else {
  for (const h of steps(501, 669, 20)) for (const w of steps(501, 892, 20)) if (w >= h) sizes.push([w, h]);
  sizes.push([540, 520], [640, 501], [700, 560]);
  for (const h of [501, 521, 540]) for (const w of [708, 711, 714, 718]) sizes.push([w, h]);
  for (const h of [541, 570, 600]) for (const w of [601, 611]) sizes.push([w, h]);
}
const WHO = ['Benjamin', 'Isabella', 'Samantha', 'Jonathan'];
test('sweep', async ({ page }) => {
  test.setTimeout(500_000);
  const lines = await stepLines();
  await page.setViewportSize({ width: 640, height: 501 });
  const friends = WHO.map((n, i) => friendCard(`00000000-0000-0000-0000-0000000000f${i}`, n));
  await player(page, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse'] }, { fellowship: { friends } });
  await page.goto('/');
  await expect(page.locator('.city__friend')).toHaveCount(4);
  await expect(page.locator('.city__avatar path').first()).toBeAttached();
  await expect(page.locator('.city__nour svg path').first()).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  const out: Record<string, unknown> = {};
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
    out[`${w}x${h}`] = await page.evaluate((lines) => {
      const q = (s: string) => [...document.querySelectorAll(s)];
      const bar = document.querySelector('.square-next') as HTMLElement;
      const line = bar.querySelector('.hall-next__line') as HTMLElement;
      const was = line.textContent ?? '';
      let longest = was, top = Infinity;
      for (const t of lines) { line.textContent = t; const y = bar.getBoundingClientRect().top; if (y < top) { top = y; longest = t; } }
      type R = DOMRect;
      const cross = (a: R, b: R) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      const parts = q('.city__plaque > *').map((e) => e.getBoundingClientRect());
      const drawn = q('.city__avatar :is(path, ellipse)').map((e) => e.getBoundingClientRect());
      const got: Record<string, unknown> = {};
      for (const [which, text] of [['ordinary', was], ['longest', longest]] as const) {
        line.textContent = text;
        const b = bar.getBoundingClientRect();
        const all = q('.city__friend').map((f) => ({ f, svg: f.querySelector('svg')!.getBoundingClientRect(), tag: f.querySelector('.city__friend-name')!.getBoundingClientRect() }));
        const nour = document.querySelector('.city__nour')?.getBoundingClientRect();
        got[which] = { barTop: b.top, barSign: parts.reduce((t, p) => t + cross(p, b), 0), barNour: nour ? cross(nour, b) : 0, friends: all.map(({ f, svg, tag }, i) => {
          const goesHere = (x: number, y: number) => document.elementFromPoint(x, y)?.closest('.city__friend') === f;
          const left = Math.floor(Math.min(svg.left, tag.left)), wide = Math.ceil(Math.max(svg.right, tag.right)) - left;
          let above = new Array<number>(wide + 1).fill(0), most = 0;
          for (let y = Math.floor(svg.top); y < Math.max(svg.bottom, tag.bottom); y++) {
            const row = new Array<number>(wide + 1).fill(0);
            for (let x = 0; x < wide; x++) {
              if (!goesHere(left + x + 0.5, y + 0.5)) continue;
              row[x + 1] = 1 + Math.min(row[x]!, above[x]!, above[x + 1]!);
              most = Math.max(most, row[x + 1]!);
            }
            above = row;
          }
          // The figure as a body, without the drawing’s air at the sides.
          const body = new DOMRect(svg.left + svg.width * 0.22, svg.top + svg.height * 0.17, svg.width * 0.56, svg.height * 0.74);
          const face = new DOMRect(svg.left + svg.width * 0.3, svg.top + svg.height * 0.17, svg.width * 0.4, svg.height * 0.33);
          const under = (r: R) => (cross(r, b) > 0.5 ? r.bottom - Math.max(r.top, b.top) : 0);
          return {
            tagUnder: under(tag), bodyUnder: under(body),
            tagSign: Math.max(0, ...parts.map((p) => cross(tag, p))),
            faceSign: Math.max(0, ...parts.map((p) => cross(face, p))),
            tagYou: Math.max(0, ...drawn.map((p) => cross(tag, p))),
            tagTag: Math.max(0, ...all.filter((_, j) => j !== i).map((o) => cross(tag, o.tag))),
            tagFace: Math.max(0, ...all.filter((_, j) => j !== i).map((o) => cross(tag, new DOMRect(o.svg.left + o.svg.width * 0.3, o.svg.top + o.svg.height * 0.17, o.svg.width * 0.4, o.svg.height * 0.33)))),
            clear: most,
            mid: [0.5, 0.6, 0.7].every((d) => goesHere(svg.left + svg.width / 2, svg.top + svg.height * d)),
          };
        }) };
      }
      line.textContent = was;
      return got;
    }, lines);
  }
  writeFileSync(`/tmp/claude-0/s/975676303292/scratchpad/1478/sweep/${process.env.PROBE}.json`, JSON.stringify(out));
});
