// A signed-out visitor at the bare address goes to /welcome/ before the app's bundle is fetched
// (#748, ADR 0060). Mirrors toLanding() and the signed-out wipe in src/core/App.tsx, which stay as
// the fallback. The CSP allows no inline script, so this is a file. Any failure: the app runs as before.
// The build serves a copy under /assets with a hashed name, kept by the browser (vite.config.ts).
try {
  const l = location;
  const signedIn = Object.keys(localStorage).some(function (k) {
    return /^sb-.*-auth-token$/.test(k);
  });
  // 'waymark:goodbye' is GOODBYE_KEY (goodbye.ts). Invite links live at /join, never at /.
  if (
    l.pathname === '/' &&
    !l.hash &&
    !signedIn &&
    sessionStorage.getItem('waymark:goodbye') === null
  ) {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      l.replace('/welcome/');
    };
    // Wipe the kept deck first (packCache.ts); leaving the page would cut it short.
    const del = indexedDB.deleteDatabase('waymark-content');
    del.onsuccess = del.onerror = del.onblocked = go;
    setTimeout(go, 300);
  } else if (signedIn && l.pathname === '/' && !l.hash) {
    // The square's picture comes beside the app, not after it (#137). vite.config.ts names it.
    const square = JSON.parse(document.currentScript.dataset.square || 'null');
    if (square) {
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'image';
      link.fetchPriority = 'high'; // as PlacePicture asks for it
      // The file PlacePicture.tsx takes, or it would come twice: the first query that matches.
      const match = square.sources.find(function (s) {
        return matchMedia(s[0]).matches;
      });
      if (match) link.href = match[1];
      else {
        link.imageSizes = square.sizes;
        link.imageSrcset = square.srcSet;
      }
      document.head.append(link);
    }
  } else if (!signedIn) {
    // The sign-in screens come beside the app, not after it (#991). vite.config.ts names them.
    for (const file of (document.currentScript.dataset.signIn || '').split(' ').filter(Boolean)) {
      const link = document.createElement('link');
      link.rel = file.endsWith('.css') ? 'preload' : 'modulepreload';
      if (link.rel === 'preload') link.as = 'style';
      link.crossOrigin = '';
      link.dataset.signIn = ''; // App.tsx looks for this
      link.href = file;
      document.head.append(link);
    }
  }
} catch (e) {
  /* storage or IndexedDB blocked: the app decides */
}
