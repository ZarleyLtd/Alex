/**
 * rules.html: the club's rules, as its club admins wrote them in Club Settings.
 */
var RulesPage = (function () {
  'use strict';

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      var box = document.getElementById('rules-body');
      var rules = Formatters.paragraphs(r.club.rules);
      box.innerHTML = rules || '<p class="muted">The club hasn\'t posted its rules yet.</p>';
      var edit = document.getElementById('rules-edit');
      var sync = function () { edit.hidden = !AccountSession.isClubAdmin(r.club.clubId); };
      sync();
      window.addEventListener(AccountSession.EVENT_NAME, sync);
    });
  }

  return { init: init };
})();
