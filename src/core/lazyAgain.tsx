// A page fetched when it is first opened, that can be asked for again (#1414). Not `lazy`: React
// keeps its first failure for the life of the app, so the page would stay broken once online.
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { notLoaded } from './staleTab.ts';

/** The errors of a page whose code didn't arrive: ErrorBoundary names the connection for them. */
export { notLoaded };

/** `load` asks for its files through `loadAgain`, so asking again truly fetches. */
export function lazyAgain<P extends object>(
  load: () => Promise<ComponentType<P>>,
  // The empty span holds up the opening drawing while the page’s code is on its way.
  waiting: ReactNode = <span className="page__loading" />,
) {
  let got: ComponentType<P> | undefined;
  return function Later(props: P) {
    const [view, setView] = useState(() => ({ Page: got }));
    useEffect(() => {
      if (view.Page) return;
      load().then(
        (Page) => setView({ Page: (got = Page) }),
        (error: unknown) => {
          if (typeof error === 'object' && error) notLoaded.add(error);
          setView(() => {
            throw error; // while drawing, so the boundary shows
          });
        },
      );
    }, [view]);
    return view.Page ? <view.Page {...props} /> : waiting;
  };
}
