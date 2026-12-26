// Serves ./dist the way Vercel does (HTTP/2, brotli, its Content-Security-Policy), with a sample
// written into the page, and answers for the database. Used by shoot.ts; nothing here ships.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createSecureServer } from 'node:http2';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { transform } from 'lightningcss';
import { FAKE_SUPABASE_URL, fakeSupabase } from '../../../tests/e2e/fake-supabase.ts';

export const root = join(import.meta.dirname, '../../..');
const dist = join(root, 'dist');
const samples = join(import.meta.dirname, 'samples');
/** The second round's samples (round2/), and the pictures each asks for with the page. */
export const round2 = join(import.meta.dirname, 'round2');
export const ROUND2: Record<string, [file: string, media?: string][]> = {
  gates: [
    ['gate-phone.svg', '(max-aspect-ratio: 59/100)'],
    ['gate-wide.svg', '(min-aspect-ratio: 59/100)'],
    ['far.avif'],
  ],
  drawing: [],
  night: [],
  signs: [
    ['soft-phone.avif', '(max-aspect-ratio: 999/1000)'],
    ['soft-wide.avif', '(min-aspect-ratio: 1)'],
  ],
  compass: [],
};
/** The third round's two (round3/). They take round 2's common.css. */
export const round3 = join(import.meta.dirname, 'round3');
export const ROUND3: typeof ROUND2 = {
  gates3: [['gates-wide.svg', '(min-aspect-ratio: 1)'], ['square.avif']],
  drawing3: [],
};
const folder = (sample: string) =>
  sample in ROUND3 ? round3 : sample in ROUND2 ? round2 : samples;
const read = (file: string) => readFileSync(file, 'utf8');

/** What a sample adds to the built page: its styles before the app's, its markup beside #root. */
export function pageOf(sample: string) {
  const built = read(join(dist, 'index.html'));
  if (sample === 'today') return built;
  const app = /<link rel="stylesheet"[^>]*>/.exec(built)?.[0];
  if (!app) throw new Error('The build has no stylesheet');
  // The app's styles go after the sample's markup: the browser paints what stands before them.
  return built
    .replace(
      app,
      `<link rel="stylesheet" href="/assets/opening-${sample}.css">${(ROUND2[sample] ?? ROUND3[sample] ?? [])
        .map(
          ([file, media]) =>
            `<link rel="preload" as="image" href="/assets/${file}"${media ? ` media="${media}"` : ''}>`,
        )
        .join('')}`,
    )
    .replace(
      '<div id="root"></div>',
      `<div id="root"></div>${read(join(folder(sample), `${sample}.html`)).trim()}${app}`,
    );
}

/** A sample's styles: what all share, the square's place where it is drawn, and its own. */
export const stylesOf = (sample: string) =>
  sample in ROUND3
    ? read(join(round2, 'common.css')) + read(join(round3, `${sample}.css`))
    : ['common', ...(sample === 'gate' || sample in ROUND2 ? [] : ['geometry']), sample]
        .map((name) => read(join(folder(sample), `${name}.css`)))
        .join('');

/** As the build would pack it. */
export const packedCss = (css: string) =>
  transform({ filename: 'opening.css', code: Buffer.from(css), minify: true }).code;

/** What first.js would say too: the square is what opens (signed in, at the bare address). */
const SQUARE_OPENS = `
if (location.pathname === '/' && !location.hash && Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k)))
  document.documentElement.dataset.opening = 'square';
const today = new Date().toDateString();
if (localStorage.getItem('waymark:opened') === today) document.documentElement.dataset.again = '';
else localStorage.setItem('waymark:opened', today);
addEventListener('click', (e) => e.target.closest('.opening button') && location.reload());`;

const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.png': 'image/png',
};
const policy = (
  JSON.parse(read(join(root, 'vercel.json'))) as {
    headers: { headers: { key: string; value: string }[] }[];
  }
).headers[0]?.headers
  .find((h) => h.key === 'Content-Security-Policy')
  ?.value.replace("connect-src 'self'", `connect-src 'self' ${FAKE_SUPABASE_URL}`);
if (!policy) throw new Error('vercel.json has no Content-Security-Policy');

/** `hold` answers nothing for the files it matches: a dead line. */
export function serve(port: number, sample: string, hold?: RegExp) {
  const dir = mkdtempSync(join(tmpdir(), 'opening-'));
  execFileSync(
    'openssl',
    [
      ...'req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost'.split(' '),
      ...['-keyout', join(dir, 'key'), '-out', join(dir, 'cert')],
    ],
    { stdio: 'ignore' },
  );
  // Packed before the first visit, or packing would count as the line's slowness.
  const packed = new Map<string, Buffer>();
  for (const name of readdirSync(join(dist, 'assets')))
    if (/\.(js|css|svg|json)$/.test(name))
      packed.set(`/assets/${name}`, brotliCompressSync(readFileSync(join(dist, 'assets', name))));
  if (sample !== 'today')
    for (const [path] of packed)
      if (/\/first-[^/]*\.js$/.test(path))
        packed.set(path, brotliCompressSync(readFileSync(join(dist, path), 'utf8') + SQUARE_OPENS));
  const server = createSecureServer(
    { key: readFileSync(join(dir, 'key')), cert: readFileSync(join(dir, 'cert')) },
    (req, res) => {
      const path = new URL(req.url, 'https://localhost').pathname;
      if (hold?.test(path)) return;
      const drawn = [round3, round2]
        .map((dir) => join(dir, 'drawn', path.replace('/assets/', '')))
        .find((file) => existsSync(file));
      const file = path.startsWith('/welcome')
        ? join(dist, 'welcome/index.html')
        : path.startsWith('/assets/') && extname(path) && drawn
          ? drawn
          : join(dist, path);
      const opening = path === `/assets/opening-${sample}.css`;
      const isFile = extname(file) !== '' && existsSync(file);
      const type = isFile || opening ? (TYPES[extname(path)] ?? 'text/html') : 'text/html';
      const body = opening
        ? Buffer.from(packedCss(stylesOf(sample)))
        : isFile
          ? readFileSync(file)
          : Buffer.from(pageOf(sample));
      const text = /text|json|svg/.test(type);
      if (text && !packed.has(path)) packed.set(path, brotliCompressSync(body));
      res.writeHead(200, {
        'content-type': type,
        'content-security-policy': policy,
        'cache-control': path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
        ...(text && { 'content-encoding': 'br' }),
      });
      res.end(text ? packed.get(path) : body);
    },
  );
  return new Promise<() => void>((done) => server.listen(port, () => done(() => server.close())));
}

/** The end-to-end tests' database, answering over the line, 40 ms a call, instead of in the page. */
export async function database() {
  type Handler = (route: unknown) => Promise<void>;
  let answer: Handler = () => Promise.resolve();
  const page = {
    on: () => {},
    route: (_: string, handler: Handler) => Promise.resolve(void (answer = handler)),
  };
  await fakeSupabase(page as never);
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const cors = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*',
        'access-control-allow-methods': '*',
        'access-control-max-age': '600',
      };
      if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
      const sent = Buffer.concat(chunks).toString();
      const request = {
        url: () => `${FAKE_SUPABASE_URL}${req.url}`,
        method: () => req.method,
        headers: () => req.headers,
        postData: () => sent || null,
        postDataJSON: () => (sent ? (JSON.parse(sent) as unknown) : null),
      };
      type Reply = { status?: number; json?: unknown; body?: string; headers?: object };
      const fulfill = (r: Reply) => {
        setTimeout(() => {
          res.writeHead(r.status ?? 200, {
            'content-type': 'application/json',
            ...cors,
            ...r.headers,
          });
          res.end(r.json === undefined ? (r.body ?? '') : JSON.stringify(r.json));
        }, 40);
        return Promise.resolve();
      };
      void answer({ request: () => request, fulfill, abort: () => res.destroy() });
    });
  });
  await new Promise<void>((done) => server.listen(54321, '127.0.0.1', done));
  return () => server.close();
}
