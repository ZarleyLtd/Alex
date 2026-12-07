/**
 * results.html: a competition's played matches, newest first, grouped by date.
 * Results waiting for approval are marked; whoever may change a result can do so here too.
 */
var ResultsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var data = null;

  function sortKey(f) {
    return (f.matchDate || '0000-00-00') + '|' + (f.resultPostedAt || '');
  }

  function render() {
    var box = document.getElementById('results-body');
    var comp = data.competition;
    var summary = document.getElementById('comp-summary');
    if (!comp) {
      summary.textContent = '';
      box.innerHTML = '<p class="muted">No competitions yet.</p>';
      return;
    }
    var played = League.visibleFixtures(data.fixtures || []).filter(League.hasResult);
    var pending = played.filter(function (f) { return !f.resultApproved; }).length;
    summary.innerHTML = esc([Formatters.compTypeLabel(comp.competitionType), Formatters.gameLabel(comp.gameType)].join(' · ')) +
      ' · ' + played.length + ' result' + (played.length === 1 ? '' : 's') +
      (pending ? ' (' + pending + ' awaiting approval)' : '') +
      (comp.competitionType === 'league' ? ' · <a href="' + esc(AppConfig.pageUrl('standings.html', { comp: comp.compId })) + '">Standings</a>' : '') +
      ' · <a href="' + esc(AppConfig.pageUrl('fixtures.html', { comp: comp.compId })) + '">Fixtures</a>';
    if (!played.length) {
      box.innerHTML = '<p class="muted">No results yet.</p>';
      return;
    }
    played.sort(function (a, b) { return sortKey(a) < sortKey(b) ? 1 : sortKey(a) > sortKey(b) ? -1 : 0; });
    var html = '';
    var current = null;
    played.forEach(function (f) {
      var day = f.matchDate || '';
      if (day !== current) {
        if (current !== null) html += '</ul></section>';
        html += '<section class="round"><h2 class="round__title">' + esc(day ? Formatters.formatDate(day) : 'Date not given') + '</h2><ul class="fx-list">';
        current = day;
      }
      html += League.fixtureRow(f, { club: club, showDate: false, showRound: true, compType: comp.competitionType });
    });
    box.innerHTML = html + '</ul></section>';
  }

  function load(compId) {
    League.setCompInQuery(compId);
    return ApiClient.get('getFixtures', compId ? { comp: compId } : null)
      .then(function (res) { data = res; render(); })
      .catch(function (err) {
        document.getElementById('results-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
  }

  function onListClick(ev) {
    var btn = ev.target.closest('button[data-act="result"]');
    if (!btn) return;
    var id = btn.closest('[data-fixture]').getAttribute('data-fixture');
    var f = (data.fixtures || []).filter(function (x) { return x.fixtureId === id; })[0];
    if (f) {
      ResultDialog.open({ fixture: f, competition: data.competition, club: club, onSaved: function () { return load(data.competition.compId); } });
    }
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      var select = document.getElementById('comp-select');
      document.getElementById('results-body').addEventListener('click', onListClick);
      window.addEventListener(AccountSession.EVENT_NAME, function () { if (data) render(); });
      ApiClient.get('getCompetitions').then(function (res) {
        var chosen = League.fillCompSelect(select, res.competitions || []);
        select.hidden = !chosen;
        select.addEventListener('change', function () { load(select.value); });
        if (!chosen) {
          document.getElementById('results-body').innerHTML = '<p class="muted">No competitions yet.</p>';
          return;
        }
        return load(chosen);
      }).catch(function (err) {
        document.getElementById('results-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
    });
  }

  return { init: init };
})();
