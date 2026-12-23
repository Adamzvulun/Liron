import { useEffect } from 'react';

/** The tab and the history list name the screen, not only the app (WCAG 2.4.2). */
export function useTitle(name: string) {
  useEffect(() => {
    document.title = `${name} – Waymark`;
    return () => {
      document.title = 'Waymark';
    };
  }, [name]);
}
