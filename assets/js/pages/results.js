/**
 * results.html: a competition's played matches, newest first, grouped by date.
 * Results waiting for approval are marked; whoever may change a result can do so here too.
 * Filters (shown only when they apply): group, for a league with several groups, and My matches.
 */
var ResultsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var comps = [];
  var data = null;

  /** The day a result is listed under: its match date; for a ladder challenge with none, the day it was posted. */
  function dayOf(f) {
    if (f.matchDate) return f.matchDate;
    return f.ladder && f.resultPostedAt ? String(f.resultPostedAt).slice(0, 10) : '';
  }

  function sortKey(f) {
    return (dayOf(f) || '0000-00-00') + '|' + (f.resultPostedAt || '');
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
      (League.hasStandings(comp) ? ' · <a href="' + esc(AppConfig.pageUrl('standings.html', { comp: comp.compId })) + '">' + (League.isLadder(comp) ? 'Ladder' : 'Standings') + '</a>' : '') +
      ' · <a href="' + esc(AppConfig.pageUrl('fixtures.html', { comp: comp.compId })) + '">' + (League.isLadder(comp) ? 'Challenges' : 'Fixtures') + '</a>' +
      League.linkedCompsHtml(comps, comp, 'results.html');
    if (!played.length) {
      box.innerHTML = '<p class="muted">No results yet.</p>';
      return;
    }
    var opts = {
      group: document.getElementById('group-filter').value,
      mine: document.getElementById('mine-filter').checked ? League.myPlayerId(club) : ''
    };
    played = played.filter(function (f) { return League.matchFilter(f, opts); });
    if (!played.length) {
      box.innerHTML = '<p class="muted">No results fit these filters.</p>';
      return;
    }
    played.sort(function (a, b) { return sortKey(a) < sortKey(b) ? 1 : sortKey(a) > sortKey(b) ? -1 : 0; });
    var html = '';
    var current = null;
    played.forEach(function (f) {
      var day = dayOf(f);
      if (day !== current) {
        if (current !== null) html += '</ul></section>';
        html += '<section class="round"><h2 class="round__title">' + esc(day ? Formatters.formatDate(day) : 'Date not given') + '</h2><ul class="fx-list">';
        current = day;
      }
      html += League.fixtureRow(f, { club: club, showDate: false, showRound: true, compType: comp.competitionType });
    });
    box.innerHTML = html + '</ul></section>';
  }

  /** Group select for a league with more than one group; My matches when you play in it. */
  function renderFilters() {
    var comp = data.competition;
    var groups = comp && !League.isBracket(comp) ? (data.groups || []) : [];
    var gsel = document.getElementById('group-filter');
    var keep = gsel.value;
    gsel.innerHTML = '<option value="">All groups</option>' + groups.map(function (g) {
      return '<option value="' + esc(g.groupId) + '"' + (g.groupId === keep ? ' selected' : '') + '>' + esc(g.name) + '</option>';
    }).join('');
    var showGroups = groups.length > 1;
    document.getElementById('group-filter-wrap').hidden = !showGroups;
    var me = League.myPlayerId(club);
    var inIt = !!me && (data.fixtures || []).some(function (f) { return f.playerAId === me || f.playerBId === me; });
    document.getElementById('mine-wrap').hidden = !inIt;
    if (!inIt) document.getElementById('mine-filter').checked = false;
    document.getElementById('results-filters').hidden = !showGroups && !inIt;
  }

  function load(compId) {
    League.setCompInQuery(compId);
    return ApiClient.get('getFixtures', compId ? { comp: compId } : null)
      .then(function (res) { data = res; renderFilters(); render(); })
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
      ['group-filter', 'mine-filter'].forEach(function (id) {
        document.getElementById(id).addEventListener('change', render);
      });
      window.addEventListener(AccountSession.EVENT_NAME, function () { if (data) { renderFilters(); render(); } });
      ApiClient.get('getCompetitions').then(function (res) {
        comps = res.competitions || [];
        var chosen = League.fillCompSelect(select, comps);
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
