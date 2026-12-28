import type { Plugin } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sourcesOf } from './src/core/places/sources.ts';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

/**
 * The address link previews load the card from: apps want it whole. Vercel names the live
 * site's shortest address (its own domain once there is one) at build time; elsewhere the
 * card's path stays relative.
 */
export const siteUrl = (env: Record<string, string | undefined> = process.env) =>
  env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '';

/**
 * The first script (public/first.js), built under a hashed name so a later visit already has it
 * (#137), with the files it asks for beside the app named on its tag: the sign-in screens for a
 * signed-out visit (#991), the square's picture for a signed-in one. The dev server serves the
 * file as it is, with no names.
 */
const firstScript: Plugin = {
  name: 'first-script',
  apply: 'build',
  buildStart() {
    this.emitFile({ type: 'asset', name: 'first.js', source: readFileSync('public/first.js') });
  },
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      if (!bundle || !html.includes('src="/first.js"')) return html;
      const all = Object.values(bundle);
      const chunks = all.filter((f) => f.type === 'chunk');
      const assets = all.filter((f) => f.type === 'asset');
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
      const square = sourcesOf('square', (file) => {
        const path = `assets/places/${file}`;
        const asset = assets.find((a) => a.originalFileNames.some((n) => n.endsWith(path)));
        if (!asset) throw new Error(`The build has no ${path}`);
        return `/${asset.fileName}`;
      });
      const first = assets.find((a) => a.names.includes('first.js'));
      if (!first) throw new Error('The first script has no file');
      const data = JSON.stringify({
        sources: square.sources,
        sizes: square.sizes,
        srcSet: square.srcSet,
      }).replaceAll('"', '&quot;');
      const signIn = [...files].map((f) => `/${f}`).join(' ');
      return html.replace(
        'src="/first.js"',
        `src="/${first.fileName}" data-sign-in="${signIn}" data-square="${data}"`,
      );
    },
  },
};

/**
 * The gold drawing while Waymark opens (#1599, src/core/opening/): on the app's page only, its
 * styles first in the head, its markup beside #root (React clears what is inside), and the app's
 * stylesheet after it, so the drawing paints without waiting for that (WebKit waits all the same,
 * #1780). Nothing inline: the content-security rules refuse it.
 */
const opening: Plugin = (() => {
  const file = (name: string) => readFileSync(`src/core/opening/${name}`, 'utf8');
  let build = false;
  // theme.css's own lines for the page's text size and the small corner: it says each once, and
  // the drawing comes first.
  const fromTheme = () => {
    const theme = readFileSync('src/core/theme.css', 'utf8');
    const lines = [/^\s*(font-size: [^;]+;)/, /^\s*(--radius-small: [^;]+;)/].map((of) => {
      const line = new RegExp(`^:root \\{[^}]*?${of.source}`, 'm').exec(theme)?.[1];
      if (!line) throw new Error(`No :root line for ${of.source} in src/core/theme.css`);
      return line;
    });
    return `:root { ${lines.join(' ')} }\n`;
  };
  return {
    name: 'opening',
    configResolved(config) {
      build = config.command === 'build';
    },
    buildStart() {
      if (!build) return; // the dev server serves the file as it is
      this.emitFile({
        type: 'asset',
        name: 'opening.css',
        source: (fromTheme() + file('opening.css'))
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/\s+/g, ' '),
      });
    },
    // The dev server’s copy of the same.
    transform(code, id) {
      if (!build && id.split('?')[0]?.endsWith('/core/opening/opening.css'))
        return fromTheme() + code;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!html.includes('<div id="root"></div>')) return html;
        const built = Object.values(bundle ?? {}).find(
          (f) => f.type === 'asset' && f.names.includes('opening.css'),
        );
        const href = built ? `/${built.fileName}` : '/src/core/opening/opening.css';
        const app = html.match(/[ \t]*<link rel="stylesheet"[^>]*>\n?/g) ?? [];
        return app
          .reduce((page, link) => page.replace(link, ''), html)
          .replace('<title>', () => `<link rel="stylesheet" href="${href}">\n    <title>`)
          .replace(
            '<div id="root"></div>',
            () => `<div id="root"></div>\n    ${file('opening.html').trim()}\n${app.join('')}`,
          );
      },
    },
  };
})();

/**
 * Puts `wholeFirst` (core/loadAgain.ts) around the helper Vite runs every import() through, which
 * alone has the list of a part's files (#1612). A Vite that renames either fails the build.
 */
const wholeParts = (): Plugin => {
  const helper = '\0vite/preload-helper.js';
  const made = 'export const __vitePreload = ';
  let wrapped = false;
  return {
    name: 'whole-parts',
    apply: 'build',
    transform(code, id) {
      if (id !== helper) return;
      if (!code.includes(made) || !code.includes('const assetsURL = '))
        this.error('Vite’s preload helper has changed: see wholeParts in vite.config.ts');
      wrapped = true;
      return {
        code: `import { wholeFirst } from ${JSON.stringify(resolve('src/core/loadAgain.ts'))};
${code.replace(made, 'const vitePreload = ')}
export const __vitePreload = wholeFirst(vitePreload, assetsURL);`,
        map: null,
      };
    },
    buildEnd(error) {
      if (!error && !wrapped) this.error('Vite’s preload helper wasn’t found: see wholeParts');
    },
  };
};

// A regular responsive website: no PWA plugin, no service worker (ADR 0005).
export default defineConfig({
  // The error log says which release a crash came from (ADR 0058).
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    { name: 'site-url', transformIndexHtml: (html) => html.replaceAll('%SITE%', siteUrl()) },
    firstScript,
    opening,
    wholeParts(),
  ],
  build: {
    // A small lit cut-out would otherwise be written into the startup script as text, and so would a
    // small shape of the people's, which the content-security rules then won't let be fetched.
    assetsInlineLimit: (file) => (/\.(avif|json)$/.test(file) ? false : undefined),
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
