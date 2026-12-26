import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ServicesView } from './Services.tsx';

describe('the services in Health', () => {
  it('lists each one as set up or not', () => {
    const html = renderToStaticMarkup(
      <ServicesView data={{ say: true, talk: false, radio: true, voice: false }} />,
    );
    expect([...html.matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1])).toEqual([
      'Sit and talk: not set up on this site',
      'Say it: set up',
      'Radio operators: set up',
      'Regulars’ voices: not set up on this site',
    ]);
  });

  it('says so while it checks and when the check fails', () => {
    const checking = renderToStaticMarkup(<ServicesView data={null} />);
    expect(checking).toContain('role="status"');
    // Under its own heading, or it reads as part of Usage above it.
    expect(checking).toMatch(/<h2[^>]*>Services<\/h2>/);
    const failed = renderToStaticMarkup(<ServicesView data="error" />);
    expect(failed).toContain('role="alert"');
    expect(failed).toMatch(/<h2[^>]*>Services<\/h2>/);
    expect(failed).not.toContain('<li>');
  });
});
