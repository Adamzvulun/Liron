// A signed-out visitor at the bare address goes to /welcome/ before the app's bundle is fetched
// (#748, ADR 0060). Mirrors toLanding() and the signed-out wipe in src/core/App.tsx, which stay as
// the fallback. The CSP allows no inline script, so this is a file. Any failure: the app runs as before.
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
