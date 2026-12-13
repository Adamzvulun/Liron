import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UsageView } from './Usage.tsx';
import type { Usage } from './usage-rows.ts';

const U: Usage = {
  songs_spent_micro: 2_500_000,
  groq_used: 1600,
  groq_cap: 1500,
  speech_at_cap: 1,
  speech_cap: 100,
  song_at_cap: 2,
  song_cap: 30,
  testing_requests: 3,
  testing_cap: 50,
  db_bytes: 100 * 1024 * 1024,
  db_cap_bytes: 500 * 1024 * 1024,
};

describe('the usage panel', () => {
  it('draws a labeled meter with value / cap for each limit', () => {
    const html = renderToStaticMarkup(<UsageView data={U} />);
    expect(html.match(/role="meter"/g)).toHaveLength(4);
    expect(html).toContain('$2.50 / $8.00');
    expect(html).toContain('Groq checks today (Say it and Sing it)');
    expect(html).toContain('1,600 / 1,500');
    expect(html).toContain('100 MB / 500 MB');
    expect(html).toContain('2 for Sing it (30 each)');
  });

  it('stops a bar at full when a number is past its cap', () => {
    const html = renderToStaticMarkup(<UsageView data={U} />);
    expect(html).toContain('aria-valuenow="1500"');
    expect(html).toContain('width:100%');
  });

  it('shows loading and error states', () => {
    expect(renderToStaticMarkup(<UsageView data={null} />)).toContain('role="status"');
    expect(renderToStaticMarkup(<UsageView data="error" />)).toContain('role="alert"');
  });
});
