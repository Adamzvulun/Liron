// A signed-out visitor at the bare address goes to /welcome/ before the app's bundle is fetched
// (#748, ADR 0060). Mirrors toLanding() and the signed-out wipe in src/core/App.tsx, which stay as
// the fallback. The CSP allows no inline script, so this is a file. Any failure: the app runs as before.
// The build serves a copy under /assets with a hashed name, kept by the browser (vite.config.ts).
// The gold drawing over the page while it opens (src/core/opening/): taken out once it has left,
// so it never returns, and its Try again reloads, which keeps an invite link's code.
// The names are opening.css's: "gone" as the ready page's way out, "fade" with no square picture.
addEventListener('animationstart', function (e) {
  if (e.animationName !== 'opening-gone') return;
  e.target.setAttribute('data-leaving', '');
  e.target.setAttribute('aria-hidden', 'true');
  // A place focuses its title as it arrives (PlaceScreen.tsx), and hidden it couldn't take it.
  const title = document.querySelector('.place-screen[data-place] h1[tabindex]');
  if (title && document.activeElement === document.body) title.focus();
});
addEventListener('animationend', function (e) {
  if (e.animationName === 'opening-gone' || e.animationName === 'opening-fade') e.target.remove();
});
addEventListener('click', function (e) {
  if (e.target.closest && e.target.closest('.opening button')) location.reload();
});
// The build puts the app's stylesheet after the drawing, which then paints without it. Its place
// is in the head, before the styles of code loaded later, which must win over it: a copy goes
// there (cached, so no second download) and the first one leaves once the copy is in.
addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('body > link[rel="stylesheet"]').forEach(function (late) {
    const copy = late.cloneNode();
    copy.onload = function () {
      late.remove();
    };
    document.head.querySelector('link[rel="stylesheet"]').after(copy);
  });
});
// Opened before today: the drawing is there at once (opening.css).
try {
  const today = new Date().toDateString();
  if (localStorage.getItem('waymark:opened') === today) document.documentElement.dataset.again = '';
  else localStorage.setItem('waymark:opened', today);
} catch (e) {
  /* storage blocked: the drawing is drawn each time */
}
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
    // On to /welcome/: no drawing for the moment before it.
    document.documentElement.dataset.opening = 'none';
  } else if (signedIn && l.pathname === '/' && !l.hash) {
    // The square opens: the drawing lies where its picture will (opening.css).
    document.documentElement.dataset.opening = 'square';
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
