import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UsageView } from './Usage.tsx';
import { meterState, type Usage } from './usage-rows.ts';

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
  it('draws a labeled meter with value of cap for each limit', () => {
    const html = renderToStaticMarkup(<UsageView data={U} />);
    expect(html.match(/role="meter"/g)).toHaveLength(4);
    expect(html).toContain('$2.50 of $8.00');
    expect(html).toContain('Groq checks in use (Say it and Sing it)');
    expect(html).toContain('1,600 of 1,500');
    expect(html).toContain('100 MB of 500 MB');
    // No player has a cap of their own now (ADR 0078).
    expect(html).not.toContain('daily cap');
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

  it('reads each meter as a percent in words, with the 80% tick', () => {
    const html = renderToStaticMarkup(<UsageView data={U} />);
    expect(html).toContain('31% used');
    expect(html).toContain('106% used. At the limit');
    expect(html).toContain('admin-usage__meter--full');
    expect(html).toContain('admin-usage__tick');
    expect(html).toContain('The tick on each bar marks 80%.');
  });
});

describe('meterState', () => {
  it('is plain at 0 and at exactly 80%, amber just over, red at and past the cap', () => {
    expect(meterState(0, 100)).toEqual({ pct: 0, level: 'ok', word: '' });
    expect(meterState(80, 100)).toEqual({ pct: 80, level: 'ok', word: '' });
    expect(meterState(81, 100)).toMatchObject({ level: 'warn', word: 'Getting full' });
    expect(meterState(100, 100)).toEqual({ pct: 100, level: 'full', word: 'At the limit' });
    expect(meterState(1495, 1500)).toMatchObject({ pct: 99, level: 'warn' }); // 99.7% is not 100
    expect(meterState(120, 100)).toMatchObject({ pct: 120, level: 'full' });
    expect(meterState(29, 100)).toMatchObject({ pct: 29 }); // (29 / 100) * 100 is 28.999…
  });
  it('does not divide by a zero cap', () => {
    expect(meterState(5, 0)).toEqual({ pct: 0, level: 'ok', word: '' });
  });
});
