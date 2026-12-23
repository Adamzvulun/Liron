import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DeleteDialog } from './DeleteDialog.tsx';

describe('the delete dialog', () => {
  it('says what stays: the shared songs, without the player’s name (#974)', () => {
    const source = { download: () => Promise.resolve(true), remove: () => Promise.resolve(null) };
    const html = renderToStaticMarkup(<DeleteDialog source={source} onClose={() => {}} />);
    expect(html).toContain('stay in the shared songs without your name');
    expect(html).toContain('any request to join the testing made with your email');
  });
});
