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
    { root: 'master-accounts-root', module: 'MasterAccountsPage' },
    { root: 'feedback-root', module: 'FeedbackPage' },
    { root: 'not-found-root', module: 'NotFoundPage' },
    { root: 'player-root', module: 'PlayerPage' },
    { root: 'fees-root', module: 'FeesPage' }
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
