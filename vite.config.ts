import type { Plugin } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

/**
 * The address link previews load the card from: apps want it whole. Vercel names the live
 * site's shortest address (its own domain once there is one) at build time; elsewhere the
 * card's path stays relative.
 */
export const siteUrl = (env: Record<string, string | undefined> = process.env) =>
  env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '';

/**
 * Names the sign-in screens' built files on the first script's tag, so a signed-out visit can fetch
 * them beside the app instead of after it (#991, public/first.js). Nothing on the dev server.
 */
const signInFiles: Plugin = {
  name: 'sign-in-files',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      if (!bundle || !html.includes('src="/first.js"')) return html;
      const chunks = Object.values(bundle).filter((f) => f.type === 'chunk');
      const files = new Set<string>();
      const add = (name: string) => {
        const chunk = chunks.find((c) => c.fileName === name);
        if (!chunk || chunk.isEntry || files.has(name)) return;
        files.add(name);
        chunk.viteMetadata?.importedCss.forEach((css) => files.add(css));
        chunk.imports.forEach(add);
      };
      const screens = chunks.find((c) => c.facadeModuleId?.endsWith('/auth/AuthScreens.tsx'));
      if (!screens) throw new Error('The sign-in screens have no file of their own');
      add(screens.fileName);
      return html.replace(
        'src="/first.js"',
        `src="/first.js" data-sign-in="${[...files].map((f) => `/${f}`).join(' ')}"`,
      );
    },
  },
};

type Picture = { file: string; width: number; height: number };

/**
 * `virtual:places-startup`: what the startup script needs of the places' pictures (#1047). Their
 * stations, outlines and cut-outs stay in places.json, for the place that uses them; only the
 * square, which opens with the app, has its stage here, and only where it is imported.
 */
export function startupList(json: string) {
  const places = JSON.parse(json) as Record<
    string,
    { ground: string; pictures: Picture[]; stage?: unknown }
  >;
  const list = Object.fromEntries(
    Object.entries(places).map(([id, { ground, pictures }]) => [
      id,
      {
        ground,
        pictures: pictures.map(({ file, width, height }) => ({ file, width, height })),
      },
    ]),
  );
  return `export default ${JSON.stringify(list)};
export const squareStage = ${JSON.stringify(places.square?.stage ?? null)};`;
}

export const placesStartup: Plugin = {
  name: 'places-startup',
  resolveId: (id) => (id === 'virtual:places-startup' ? '\0places-startup' : undefined),
  load(id) {
    if (id !== '\0places-startup') return;
    const file = resolve(import.meta.dirname, 'src/assets/places/places.json');
    this.addWatchFile(file);
    return startupList(readFileSync(file, 'utf8'));
  },
};

// A regular responsive website: no PWA plugin, no service worker (ADR 0005).
export default defineConfig({
  // The error log says which release a crash came from (ADR 0058).
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    placesStartup,
    { name: 'site-url', transformIndexHtml: (html) => html.replaceAll('%SITE%', siteUrl()) },
    signInFiles,
  ],
  build: {
    // A small lit cut-out would otherwise be written into the startup script as text.
    assetsInlineLimit: (file) => (file.endsWith('.avif') ? false : undefined),
    // The landing page (welcome/) is a second page beside the app: plain HTML, no React.
    rolldownOptions: {
      input: { main: resolve('index.html'), welcome: resolve('welcome/index.html') },
    },
  },
  test: {
    // The database tests' first file builds every migration for all of them (the rest wait for it):
    // that took 3 to 7 s a file before #1114, over 10 (the default) on one slow CI runner (#1059).
    hookTimeout: 30_000,
    globalSetup: ['supabase/tests/globalSetup.ts'],
    // SQL isn't imported, so watch mode has to be told that a change to it matters.
    forceRerunTriggers: [...configDefaults.forceRerunTriggers, '**/supabase/**/*.sql'],
    include: ['src/**/*.test.{ts,tsx}', 'supabase/tests/**/*.test.ts', 'tests/**/*.test.ts'],
    // `npm run coverage` (ADR 0030): a report to read, not a gate.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'api/**/*.ts', 'scripts/**/*.ts'],
      exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts'],
      reporter: ['text-summary', 'html'],
    },
  },
});
