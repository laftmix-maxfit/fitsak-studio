// Runs between js/config.js and js/app.js on /play only.
(function () {
  "use strict";
  // Clarity records pointer movements, i.e. the drawing itself. It stays off here (GA4 and the consent banner work as usual).
  if (window.FS_CONFIG) window.FS_CONFIG.CLARITY_ID = "CLARITY_ID";

  // One address in analytics and in the address bar: /play.html becomes /play (the query with utm_* is kept)
  try {
    var canonical = new URL(document.querySelector('link[rel="canonical"]').href);
    var here = window.location;
    if (here.hostname === canonical.hostname && here.pathname !== canonical.pathname) {
      window.history.replaceState(null, "", canonical.pathname + here.search + here.hash);
    }
  } catch (e) { /* cosmetic only */ }
})();
