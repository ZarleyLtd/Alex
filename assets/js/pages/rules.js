/**
 * rules.html: the club's rules, as its club admins wrote them in Club Settings.
 * A line starting "## " starts a section: each shows as a closed <details> (Open all / Close all
 * at the top); tapping an open section's text closes it, scrolling its heading back into view if
 * it had gone off the top. Text before the first heading is an open introduction.
 * ?previous=1 shows the rules the club kept when it last replaced them.
 */
var RulesPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;

  function render(box, text) {
    var parts = Formatters.ruleSections(text);
    var html = parts.intro ? '<div class="rules__intro">' + Formatters.paragraphs(parts.intro) + '</div>' : '';
    html += parts.sections.map(function (s) {
      return '<details class="rules-section" data-help="rules.section"><summary class="rules-section__title">' + esc(s.title) + '</summary>' +
        '<div class="rules-section__body">' + (Formatters.paragraphs(s.body) || '<p class="muted">Nothing here yet.</p>') + '</div></details>';
    }).join('');
    box.innerHTML = html;
    return parts.sections.length;
  }

  /** Open all / Close all, and its label following the sections as they open and close. */
  function wireSections(box, toggle) {
    var all = function () { return box.querySelectorAll('.rules-section'); };
    var sync = function () {
      var anyClosed = Array.prototype.some.call(all(), function (d) { return !d.open; });
      toggle.textContent = anyClosed ? 'Open all' : 'Close all';
    };
    toggle.hidden = false;
    toggle.addEventListener('click', function () {
      var open = toggle.textContent === 'Open all';
      Array.prototype.forEach.call(all(), function (d) { d.open = open; });
      sync();
    });
    box.addEventListener('toggle', sync, true);
    // Tapping an open section's text closes it (not a link or selected text).
    box.addEventListener('click', function (ev) {
      var body = ev.target.closest('.rules-section__body');
      if (!body || ev.target.closest('a')) return;
      if (window.getSelection && String(window.getSelection())) return;
      var details = body.closest('.rules-section');
      var summary = details.querySelector('summary');
      var above = summary.getBoundingClientRect().top < 0;
      details.open = false;
      if (above) summary.scrollIntoView({ block: 'start' });
    });
    sync();
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      var club = r.club;
      var previous = new URLSearchParams(window.location.search).get('previous') === '1' && !!club.previousRules;
      var box = document.getElementById('rules-body');
      var text = previous ? club.previousRules : club.rules;
      if (!String(text || '').trim()) {
        box.innerHTML = '<p class="muted">The club hasn\'t posted its rules yet.</p>';
      } else if (render(box, text)) {
        wireSections(box, document.getElementById('rules-toggle'));
      }

      var until = club.previousRulesUntil ? Formatters.formatDate(club.previousRulesUntil) : '';
      if (previous) {
        document.getElementById('rules-title').textContent = 'Previous rules';
        document.title = 'Previous rules · Alex';
        var note = document.getElementById('rules-previous-note');
        note.innerHTML = 'The rules ' + (until ? 'until ' + esc(until) : 'before the current ones') +
          '. <a href="' + esc(AppConfig.pageUrl('rules.html')) + '">Current rules</a>';
        note.hidden = false;
      } else if (club.previousRules) {
        var link = document.getElementById('rules-previous-link');
        link.querySelector('a').textContent = 'Previous rules' + (until ? ' (until ' + until + ')' : '');
        link.hidden = false;
      }

      var edit = document.getElementById('rules-edit');
      var sync = function () { edit.hidden = previous || !AccountSession.isClubAdmin(club.clubId); };
      sync();
      window.addEventListener(AccountSession.EVENT_NAME, sync);
    });
  }

  return { init: init };
})();
