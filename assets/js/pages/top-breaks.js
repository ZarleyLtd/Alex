/**
 * top-breaks.html: the highest breaks, across the whole club or in one snooker competition.
 * For a league with more than one group, a Group picker narrows the list to one group.
 */
var TopBreaksPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var compsById = {};
  var groupsFor = '';  // the competition whose groups the Group picker holds

  function render(list) {
    var box = document.getElementById('breaks-body');
    if (!list.length) {
      box.innerHTML = '<p class="muted">No breaks recorded yet. Breaks are added with a snooker match\'s result.</p>';
      return;
    }
    var me = League.myPlayerId(club);
    var all = !document.getElementById('comp-select').value;
    box.innerHTML = '<section class="card standings"><div class="table-scroll"><table class="st st--breaks">' +
      '<thead><tr><th class="st__pos" scope="col">#</th><th class="st__name" scope="col">Player</th><th scope="col" class="st__pts">Break</th>' +
      '<th class="st__name st__wide" scope="col">Against</th>' + (all ? '<th class="st__name st__wide" scope="col">Competition</th>' : '') +
      '<th scope="col">Date</th></tr></thead><tbody>' +
      list.map(function (b, i) {
        return '<tr' + (b.playerId === me ? ' class="is-me"' : '') + '><td class="st__pos">' + (i + 1) + '</td>' +
          '<th class="st__name" scope="row">' + esc(b.playerName) + '</th>' +
          '<td class="st__pts">' + esc(b.value) + '</td>' +
          '<td class="st__name st__wide">' + esc(b.opponentName) + '</td>' +
          (all ? '<td class="st__name st__wide">' + esc(b.compName) + '</td>' : '') +
          '<td>' + esc(b.matchDate ? Formatters.formatDate(b.matchDate) : '') + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';
  }

  /** Refills the Group picker when the competition changes; resolves once it is ready. */
  function syncGroups(compId) {
    var wrap = document.getElementById('group-filter-wrap');
    var gsel = document.getElementById('group-filter');
    if (compId === groupsFor) return Promise.resolve();
    groupsFor = compId;
    gsel.innerHTML = '';
    wrap.hidden = true;
    var comp = compsById[compId];
    if (!comp || comp.competitionType !== 'league') return Promise.resolve();
    return ApiClient.get('getCompetitionGroups', { compId: compId }).then(function (res) {
      if (groupsFor !== compId) return;
      var groups = res.groups || [];
      gsel.innerHTML = '<option value="">All groups</option>' + groups.map(function (g) {
        return '<option value="' + esc(g.groupId) + '">' + esc(g.name) + '</option>';
      }).join('');
      wrap.hidden = groups.length < 2;
    }).catch(function () { /* no picker; the list still loads */ });
  }

  function load() {
    var compId = document.getElementById('comp-select').value;
    var limit = document.getElementById('breaks-limit').value;
    League.setCompInQuery(compId);
    return syncGroups(compId).then(function () {
      var params = { limit: limit };
      if (compId) params.comp = compId;
      var group = document.getElementById('group-filter').value;
      if (compId && group) params.group = group;
      return ApiClient.get('getTopBreaks', params);
    })
      .then(function (res) { render(res.breaks || []); })
      .catch(function (err) { document.getElementById('breaks-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>'; });
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      var select = document.getElementById('comp-select');
      ApiClient.get('getCompetitions', { archived: 1 }).then(function (res) {
        var snooker = (res.competitions || []).filter(function (c) { return c.gameType === 'snooker'; });
        snooker.forEach(function (c) { compsById[c.compId] = c; });
        var wanted = League.compFromQuery();
        select.innerHTML = '<option value="">Whole club</option>' + snooker.map(function (c) {
          return '<option value="' + esc(c.compId) + '"' + (c.compId === wanted ? ' selected' : '') + '>' + esc(c.name) + (c.archived ? ' (archived)' : '') + '</option>';
        }).join('');
        select.addEventListener('change', load);
        document.getElementById('breaks-limit').addEventListener('change', load);
        document.getElementById('group-filter').addEventListener('change', load);
        return load();
      }).catch(function (err) {
        document.getElementById('breaks-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
    });
  }

  return { init: init };
})();
