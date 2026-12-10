/**
 * 404.html: shown by GitHub Pages for any address that isn't a page. Offers the last club's Home
 * (when this device has opened one) and the landing page.
 */
var NotFoundPage = (function () {
  'use strict';

  function init() {
    var last = AppConfig.lastClub();
    if (!last) return;
    var link = document.getElementById('not-found-club');
    link.href = AppConfig.pageUrl('index.html', null, last.clubId);
    link.textContent = 'Back to ' + last.name;
    link.hidden = false;
  }

  return { init: init };
})();
