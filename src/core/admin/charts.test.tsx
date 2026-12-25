import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { dateTicks, dayAt, readOut, stepDay, shortDay } from './chart-math.ts';
import { Chart } from './charts.tsx';

const mk = (n: number, f = (i: number) => i) =>
  Array.from({ length: n }, (_, i) => ({
    day: `2027-03-${String(i + 1).padStart(2, '0')}`,
    value: f(i),
  }));
const fmt = (n: number) => `${n} players`;
const html = (days: ReturnType<typeof mk>, kind: 'area' | 'bars' = 'area') =>
  renderToStaticMarkup(<Chart title="Active" days={days} kind={kind} fmt={fmt} column="Active" />);

describe('chart ticks', () => {
  it('gives first, middle and last for 7 and 30 days', () => {
    expect(dateTicks(7)).toEqual([0, 3, 6]);
    expect(dateTicks(30)).toEqual([0, 15, 29]);
  });
  it('does not repeat a tick for one or two days, and none for none', () => {
    expect(dateTicks(1)).toEqual([0]);
    expect(dateTicks(2)).toEqual([0, 1]);
    expect(dateTicks(0)).toEqual([]);
  });
  it('writes dates without a time zone', () => {
    expect(shortDay('2027-03-07')).toBe('Mar 7');
  });
});

describe('the read-out', () => {
  it('maps a tap to a day, clamped to the series', () => {
    expect(dayAt(0, 300, 30)).toBe(0);
    expect(dayAt(155, 300, 30)).toBe(15);
    expect(dayAt(-20, 300, 30)).toBe(0);
    expect(dayAt(999, 300, 30)).toBe(29);
    expect(dayAt(5, 300, 1)).toBe(0);
    expect(dayAt(5, 0, 7)).toBe(0);
  });
  it('reads the day and its value', () => {
    expect(readOut({ day: '2027-03-07', value: 12 }, fmt)).toBe('Mar 7: 12 players');
  });
});

describe('arrow keys', () => {
  it('step, stop at both ends, jump with Home and End, and ignore other keys', () => {
    expect(stepDay('ArrowLeft', 0, 7)).toBe(0);
    expect(stepDay('ArrowLeft', 3, 7)).toBe(2);
    expect(stepDay('ArrowRight', 6, 7)).toBe(6);
    expect(stepDay('ArrowRight', 3, 7)).toBe(4);
    expect(stepDay('Home', 3, 7)).toBe(0);
    expect(stepDay('End', 3, 7)).toBe(6);
    expect(stepDay('Tab', 3, 7)).toBeNull();
  });
});

describe('the chart', () => {
  it('shows 0 and the max on the value axis and the last day read out', () => {
    const m = html(mk(7));
    expect(m).toContain('>6</text>');
    expect(m).toContain('most 6 players, latest 6 players.');
    expect(html(mk(2, () => 12000))).toContain('>12000</text>');
    expect(m).toContain('>0</text>');
    expect(m).toContain('Mar 7: 6 players');
    expect(m).toContain('>Mar 4</text>');
  });
  it('survives an all-zero series: max 0, no NaN', () => {
    for (const kind of ['area', 'bars'] as const) {
      const m = html(
        mk(5, () => 0),
        kind,
      );
      expect(m).not.toContain('NaN');
      expect(m).not.toContain('Infinity');
      expect(m).toContain('most 0 players');
    }
  });
  it('draws one day', () => {
    const m = html(mk(1, () => 4));
    expect(m).not.toContain('NaN');
    expect(m).toContain('last 1 UTC day:');
    expect(m).toContain('<tr><th scope="row">2027-03-01</th><td>4</td></tr>');
  });
  it('has a hidden table row for every day, and an image label', () => {
    const m = html(mk(30));
    expect(m.match(/<tr><th scope="row">/g)).toHaveLength(30);
    expect(m).toContain('role="img"');
    expect(m).toContain('tabindex="0"');
  });
  it('draws nothing for no days', () => {
    expect(html([])).toBe('');
  });
});
