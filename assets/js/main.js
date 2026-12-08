/**
 * Router: starts contextual help, then the module of whichever page this is (found by its root
 * element). Loaded last on every page.
 */
(function () {
  'use strict';

  // Installable app (cursor-sites-shared/installable-app): the worker caches the shell for offline use.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  // TEMPORARY capture test (docs/plans/feedback-reports.md, phase 0): ?capturetest=1 on, =0 off.
  try {
    var ct = new URLSearchParams(location.search).get('capturetest');
    if (ct === '1') localStorage.setItem('alexCaptureTest', '1');
    if (ct === '0') localStorage.removeItem('alexCaptureTest');
    if (localStorage.getItem('alexCaptureTest') === '1') {
      var cts = document.createElement('script');
      cts.src = 'assets/js/spike/capture-test.js';
      document.body.appendChild(cts);
    }
  } catch (e) { /* storage blocked: no test button */ }

  var PAGES = [
    { root: 'home-root', module: 'HomePage' },
    { root: 'standings-root', module: 'StandingsPage' },
    { root: 'fixtures-root', module: 'FixturesPage' },
    { root: 'manage-fixtures-root', module: 'ManageFixturesPage' },
    { root: 'results-root', module: 'ResultsPage' },
    { root: 'competitions-root', module: 'CompetitionsPage' },
    { root: 'players-root', module: 'PlayersPage' },
    { root: 'approvals-root', module: 'ApprovalsPage' },
    { root: 'top-breaks-root', module: 'TopBreaksPage' },
    { root: 'handicaps-root', module: 'HandicapsPage' },
    { root: 'rules-root', module: 'RulesPage' },
    { root: 'club-settings-root', module: 'ClubSettingsPage' },
    { root: 'club-accounts-root', module: 'ClubAccountsPage' },
    { root: 'master-clubs-root', module: 'MasterClubsPage' },
    { root: 'master-accounts-root', module: 'MasterAccountsPage' }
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
