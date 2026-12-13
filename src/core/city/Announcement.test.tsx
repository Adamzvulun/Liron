import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AnnouncementCard } from './Announcement.tsx';
import { loadAnnouncement } from './loadAnnouncement.ts';

const client = (result: unknown, boom = false) =>
  ({
    from: () => ({
      select: () => ({
        order: () => ({
          limit: async () => {
            if (boom) throw new Error('offline');
            return result;
          },
        }),
      }),
    }),
  }) as never;

describe('the announcement card', () => {
  it('shows the text as plain text, with a labeled close button', () => {
    const html = renderToStaticMarkup(
      <AnnouncementCard message={{ id: 1, text: '<b onload=x>Hi</b>' }} onClose={() => {}} />,
    );
    expect(html).toContain('&lt;b onload=x&gt;Hi&lt;/b&gt;');
    expect(html).not.toContain('<b ');
    expect(html).toContain('Close');
  });
  it('draws nothing without a message', () => {
    expect(renderToStaticMarkup(<AnnouncementCard message={null} onClose={() => {}} />)).toBe('');
  });
  it('loads the newest row; none, an error or a thrown failure give null', async () => {
    expect(await loadAnnouncement(client({ data: [{ id: 2, text: 'Hi' }], error: null }))).toEqual({
      id: 2,
      text: 'Hi',
    });
    expect(await loadAnnouncement(client({ data: [], error: null }))).toBeNull();
    expect(await loadAnnouncement(client({ data: null, error: { message: 'no' } }))).toBeNull();
    expect(await loadAnnouncement(client(null, true))).toBeNull();
  });
});
