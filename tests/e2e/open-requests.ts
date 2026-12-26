// A test failed: what was its page still waiting for (#1204)? The log is public, so only methods,
// paths, file names, how long, and the app's own waiting words: no queries, headers or bodies.
import type { Page, Request } from '@playwright/test';
import { within } from './hang.ts';

/** Each watched page's requests with no answer yet, and when each was made. */
const pages = new Map<Page, Map<Request, number>>();

export function forgetRequests() {
  pages.clear();
}

export function watchRequests(page: Page) {
  if (pages.has(page)) return;
  const open = new Map<Request, number>();
  pages.set(page, open);
  page.on('request', (r) => open.set(r, Date.now()));
  const done = (r: Request) => open.delete(r);
  page.on('requestfinished', done);
  page.on('requestfailed', done);
}

/** In the page: its waiting lines, and the styles and scripts it linked that are still to come. */
function onThePage(files: string[]) {
  const lines = document.querySelectorAll(
    '[class*="__loading"], .arena__note, .fellowship__note, .place-wait__line',
  );
  const links = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"], link[rel="modulepreload"]',
  );
  return [
    ...[...lines].map((e) => `  waiting: .${e.className} "${e.textContent.trim().slice(0, 200)}"`),
    ...[...links].flatMap((l) => {
      const path = new URL(l.href).pathname;
      if (!files.includes(path)) return [];
      return `  link: ${l.rel} ${path.split('/').pop()} sheet ${l.sheet ? 'set' : 'not set'}`;
    }),
  ];
}

/** The report, one block to a page. It never throws: it must not change a test's result. */
export async function openReport(title: string, ms = 3000): Promise<string> {
  const out = [`OPEN when "${title}" failed`];
  let n = 0;
  for (const [page, open] of pages) {
    n++;
    try {
      if (page.isClosed()) continue;
      out.push(` page ${n}, unanswered requests: ${open.size || 'none'}`);
      const files: string[] = [];
      for (const [request, since] of open) {
        const url = new URL(request.url());
        // A data: or blob: address is its own content.
        const path = url.protocol.startsWith('http') ? url.pathname : url.protocol;
        files.push(path);
        out.push(`  ${request.method()} ${path} ${((Date.now() - since) / 1000).toFixed(1)} s`);
      }
      const seen = await within(ms, page.evaluate(onThePage, files));
      out.push(...(seen ? seen.value : ['  the page didn’t answer']));
    } catch (error) {
      out.push(`  no report: ${error instanceof Error ? error.name : 'unknown'}`);
    }
  }
  return out.join('\n');
}
