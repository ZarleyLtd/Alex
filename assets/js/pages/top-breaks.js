/**
 * top-breaks.html: the highest breaks, across the whole club or in one snooker competition.
 */
var TopBreaksPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;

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

  function load() {
    var compId = document.getElementById('comp-select').value;
    var limit = document.getElementById('breaks-limit').value;
    League.setCompInQuery(compId);
    var params = { limit: limit };
    if (compId) params.comp = compId;
    return ApiClient.get('getTopBreaks', params)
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
        var wanted = League.compFromQuery();
        select.innerHTML = '<option value="">Whole club</option>' + snooker.map(function (c) {
          return '<option value="' + esc(c.compId) + '"' + (c.compId === wanted ? ' selected' : '') + '>' + esc(c.name) + (c.archived ? ' (archived)' : '') + '</option>';
        }).join('');
        select.addEventListener('change', load);
        document.getElementById('breaks-limit').addEventListener('change', load);
        return load();
      }).catch(function (err) {
        document.getElementById('breaks-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
    });
  }

  return { init: init };
})();
