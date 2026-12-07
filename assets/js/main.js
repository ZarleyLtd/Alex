/**
 * Router: starts contextual help, then the module of whichever page this is (found by its root
 * element). Loaded last on every page.
 */
(function () {
  'use strict';

  var PAGES = [
    { root: 'home-root', module: 'HomePage' },
    { root: 'master-clubs-root', module: 'MasterClubsPage' }
  ];

  function start() {
    if (window.ContextualHelp) window.ContextualHelp.init();
    for (var i = 0; i < PAGES.length; i++) {
      var p = PAGES[i];
      if (document.getElementById(p.root) && window[p.module]) {
        window[p.module].init();
        return;
      }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
