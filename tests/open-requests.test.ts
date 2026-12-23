import type { Page } from '@playwright/test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetRequests, openReport, watchRequests } from './e2e/open-requests.ts';

function fakePage(evaluate: () => Promise<string[]> = async () => []) {
  const on: Record<string, (r: object) => void> = {};
  const page = {
    on: (event: string, heard: (r: object) => void) => (on[event] = heard),
    isClosed: () => false,
    evaluate: vi.fn(evaluate),
  };
  const request = (url: string) => ({ url: () => url, method: () => 'POST' });
  return { page: page as unknown as Page, on, request };
}

beforeEach(forgetRequests);

describe('the report on a failed browser test', () => {
  it('names what has no answer yet, by method, path and time, and nothing else', async () => {
    const { page, on, request } = fakePage(async () => ['  waiting: .arena__note "Opening…"']);
    watchRequests(page);
    watchRequests(page); // a second watch keeps the first one's requests
    const answered = request('http://x.test/rest/v1/done');
    const failed = request('http://x.test/rest/v1/failed');
    on.request?.(answered);
    on.request?.(failed);
    on.request?.(request('http://x.test/rest/v1/rpc/my_challenges?apikey=secret#tok'));
    on.request?.(request('data:text/plain,secret'));
    on.requestfinished?.(answered);
    on.requestfailed?.(failed);
    const report = await openReport('the arena');
    expect(report).toMatch(/POST \/rest\/v1\/rpc\/my_challenges \d+\.\d s/);
    expect(report).toContain('unanswered requests: 2');
    expect(report).toContain('POST data:');
    expect(report).toContain('.arena__note "Opening…"');
    expect(report).not.toMatch(/secret|done|failed\//);
  });

  it('still names the requests of a page that is stuck or gone wrong', async () => {
    const stuck = fakePage(() => new Promise(() => {}));
    const broken = fakePage(() => Promise.reject(new Error('gone')));
    for (const { page, on, request } of [stuck, broken]) {
      watchRequests(page);
      on.request?.(request('http://x.test/assets/a.js'));
    }
    const report = await openReport('stuck', 10);
    expect(report.match(/\/assets\/a\.js/g)).toHaveLength(2);
    expect(report).toContain('the page didn’t answer');
    expect(report).toContain('no report: Error');
  });
});
