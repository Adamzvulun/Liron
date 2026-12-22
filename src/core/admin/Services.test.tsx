import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ServicesView } from './Services.tsx';

describe('the services in Health', () => {
  it('lists each one as ready or not', () => {
    const html = renderToStaticMarkup(
      <ServicesView data={{ say: true, talk: false, radio: true, voice: false }} />,
    );
    expect([...html.matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1])).toEqual([
      'Sit and talk: not set up on this site',
      'Say it: ready',
      'Radio operators: ready',
      'Regulars’ voices: not set up on this site',
    ]);
  });

  it('says so while it checks and when the check fails', () => {
    expect(renderToStaticMarkup(<ServicesView data={null} />)).toContain('role="status"');
    const failed = renderToStaticMarkup(<ServicesView data="error" />);
    expect(failed).toContain('role="alert"');
    expect(failed).not.toContain('<li>');
  });
});
