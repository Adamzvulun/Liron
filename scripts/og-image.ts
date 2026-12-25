// The link preview card (public/og-image.png): what WhatsApp, Messages and the like show under
// an invite link. It is the city gate's own picture, open (art/gate.py), with the name and one
// line on a dark wood board, at the 1200 × 630 the apps expect.
//
//   node scripts/og-image.ts
//
// Run it again when the gate's picture or the line changes, and look at the picture.
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from 'playwright';

export const OG_LINE = 'Master real skills, one trial at a time';
const OUT = new URL('../public/og-image.png', import.meta.url);

const file = (path: string, type: string) =>
  `data:${type};base64,${readFileSync(new URL(`../${path}`, import.meta.url)).toString('base64')}`;
const font = (path: string) => file(`node_modules/@fontsource/${path}`, 'font/woff2');

const gate = file('src/assets/places/gate-open-1920.avif', 'image/avif');
const board = file('src/core/art/board.svg', 'image/svg+xml');

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Rakkas; src: url(${font('rakkas/files/rakkas-latin-400-normal.woff2')}); }
@font-face { font-family: Alegreya Sans; font-weight: 700; src: url(${font('alegreya-sans/files/alegreya-sans-latin-700-normal.woff2')}); }
html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
/* From a little above the middle, so the towers' roofs stay in. */
img { display: block; width: 1200px; height: 630px; object-fit: cover; object-position: 50% 35%; }
.card { position: absolute; left: 50%; bottom: 24px; transform: translateX(-50%); white-space: nowrap; text-align: center;
  border: 20px solid transparent; border-image: url(${board}) 28 fill / 20px; padding: 0 30px; color: #f9e9c4; }
h1 { margin: 0; font: 400 96px/1.15 Rakkas, serif; }
p { margin: 0 0 6px; font: 700 40px/1.2 'Alegreya Sans', sans-serif; }
</style></head><body><img src="${gate}" alt=""><div class="card"><h1>Waymark</h1><p>${OG_LINE}</p></div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
const shot = (await page.screenshot({ type: 'png' })).toString('base64');
// WhatsApp wants a small file and a drawing has few colors: 256 of them make a PNG a third the size.
const { colors, pixels } = await page.evaluate(async (src) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const context = new OffscreenCanvas(img.width, img.height).getContext('2d');
  if (!context) throw new Error('No canvas to draw on');
  context.drawImage(img, 0, 0);
  const { data } = context.getImageData(0, 0, img.width, img.height);
  const at = (i: number) => [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0] as const;
  // The palette: the commonest color of each of the 256 fullest small cubes of color space.
  const cubes = new Map<number, Map<string, number>>();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = at(i);
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const cube = cubes.get(key) ?? new Map<string, number>();
    cubes.set(key, cube);
    const color = `${r},${g},${b}`;
    cube.set(color, (cube.get(color) ?? 0) + 1);
  }
  const total = (c: Map<string, number>) => [...c.values()].reduce((a, b) => a + b, 0);
  const colors = [...cubes.values()]
    .sort((a, b) => total(b) - total(a))
    .slice(0, 256)
    .flatMap((c) => [...c].sort((a, b) => b[1] - a[1]).slice(0, 1))
    .map(([color]) => color.split(',').map(Number));
  const nearest = new Map<number, number>();
  const pixels: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = at(i);
    const key = (r << 16) | (g << 8) | b;
    let n = nearest.get(key);
    if (n === undefined) {
      const far = colors.map(
        ([R = 0, G = 0, B = 0]) => 2 * (r - R) ** 2 + 4 * (g - G) ** 2 + 3 * (b - B) ** 2,
      );
      nearest.set(key, (n = far.indexOf(Math.min(...far))));
    }
    pixels.push(n);
  }
  return { colors, pixels };
}, `data:image/png;base64,${shot}`);
await browser.close();

const chunk = (type: string, data: Uint8Array) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const [width, height] = [1200, 630];
const header = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 3, 0, 0, 0]); // 8 bits, a palette
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
const rows = Buffer.alloc((width + 1) * height); // each row starts with its filter, none
for (let y = 0; y < height; y++)
  rows.set(pixels.slice(y * width, (y + 1) * width), y * (width + 1) + 1);
writeFileSync(
  OUT,
  Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('PLTE', Buffer.from(colors.flat())),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]),
);
console.log(`Wrote ${OUT.pathname}`);
