/**
 * standings.html: league tables, one per group, already in tiebreak order from the server
 * (points, frame difference, head-to-head among the tied players). Players still level share a
 * place: the server sends position and tied, and the page shows e.g. 3=.
 */
var StandingsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var comps = [];

  /** "3" or "3=" for a shared place; falls back to the row number for an older server. */
  function posText(r, i) {
    var pos = r.position || i + 1;
    return pos + (r.tied ? '=' : '');
  }

  function table(group, comp, showTitle) {
    var me = League.myPlayerId(club);
    var fw = Formatters.frameWord(comp.gameType, true);
    var anyDrawn = group.rows.some(function (r) { return r.drawn; });
    var head = '<tr><th class="st__pos" scope="col"><abbr title="Position">#</abbr></th><th class="st__name" scope="col">Player</th>' +
      '<th scope="col"><abbr title="Played">P</abbr></th><th scope="col"><abbr title="Won">W</abbr></th>' +
      (anyDrawn ? '<th scope="col"><abbr title="Drawn">D</abbr></th>' : '') +
      '<th scope="col"><abbr title="Lost">L</abbr></th>' +
      '<th scope="col" class="st__wide"><abbr title="' + esc(fw) + ' won">F</abbr></th>' +
      '<th scope="col" class="st__wide"><abbr title="' + esc(fw) + ' lost">A</abbr></th>' +
      '<th scope="col"><abbr title="' + esc(fw) + ' difference">+/&minus;</abbr></th>' +
      '<th scope="col" class="st__pts"><abbr title="Points">Pts</abbr></th></tr>';
    var body = group.rows.map(function (r, i) {
      var diff = r.frameDiff > 0 ? '+' + r.frameDiff : String(r.frameDiff);
      return '<tr' + (r.playerId === me ? ' class="is-me"' : '') + '>' +
        '<td class="st__pos' + ((r.position || i + 1) === 1 ? ' st__pos--top' : '') + '"' + (r.tied ? ' title="Level: shares this place"' : '') + '>' + posText(r, i) + '</td>' +
        '<th class="st__name" scope="row">' + League.playerLink(r.playerId, r.playerName) + (r.unapproved ? '<span class="st__pending" title="Includes results awaiting approval">*</span>' : '') + '</th>' +
        '<td>' + r.played + '</td><td>' + r.won + '</td>' + (anyDrawn ? '<td>' + r.drawn + '</td>' : '') + '<td>' + r.lost + '</td>' +
        '<td class="st__wide">' + r.framesFor + '</td><td class="st__wide">' + r.framesAgainst + '</td>' +
        '<td>' + diff + '</td><td class="st__pts">' + r.points + '</td></tr>';
    }).join('');
    return '<section class="section card standings">' +
      (showTitle ? '<h2 class="standings__title">' + esc(group.name) + '</h2>' : '') +
      (group.rows.length
        ? '<div class="table-scroll"><table class="st">' + '<thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>'
        : '<p class="muted">No players in this group yet.</p>') +
      '</section>';
  }

  function render(res) {
    var box = document.getElementById('standings-body');
    var comp = res.competition;
    var summary = document.getElementById('comp-summary');
    if (!comp) {
      summary.textContent = '';
      box.innerHTML = '<p class="muted">No league to show yet.</p>';
      return;
    }
    summary.innerHTML = esc([Formatters.gameLabel(comp.gameType), League.bestOfText(comp.bestOf, comp.gameType),
      League.scoringText(comp)].join(' · ')) + League.linkedCompsHtml(comps, comp);
    var groups = res.groups || [];
    var anyPending = groups.some(function (g) { return g.rows.some(function (r) { return r.unapproved; }); });
    box.innerHTML = groups.map(function (g) { return table(g, comp, groups.length > 1); }).join('') +
      '<p class="muted small standings__key" data-help="standings.key">Ties are split by points, then ' + esc(Formatters.frameWord(comp.gameType)) +
      ' difference, then the results between the tied players. Players still level share a place (3=).' +
      (anyPending ? ' * includes results awaiting approval.' : '') +
      ' <a href="' + esc(AppConfig.pageUrl('fixtures.html', { comp: comp.compId })) + '">Fixtures</a>' +
      ' &middot; <a href="' + esc(AppConfig.pageUrl('results.html', { comp: comp.compId })) + '">Results</a></p>';
  }

  function load(compId) {
    League.setCompInQuery(compId);
    var box = document.getElementById('standings-body');
    box.innerHTML = '<p class="muted">Loading&hellip;</p>';
    return ApiClient.get('getStandings', compId ? { comp: compId } : null)
      .then(render)
      .catch(function (err) { box.innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>'; });
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      var select = document.getElementById('comp-select');
      ApiClient.get('getCompetitions').then(function (res) {
        comps = res.competitions || [];
        var chosen = League.fillCompSelect(select, comps, function (c) { return c.competitionType === 'league'; });
        select.hidden = !chosen;
        select.addEventListener('change', function () { load(select.value); });
        if (!chosen) {
          document.getElementById('standings-body').innerHTML = '<p class="muted">No league to show yet. Knockouts are on the <a href="' +
            esc(AppConfig.pageUrl('fixtures.html')) + '">Fixtures</a> page.</p>';
          return;
        }
        return load(chosen);
      }).catch(function (err) {
        document.getElementById('standings-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
      window.addEventListener(AccountSession.EVENT_NAME, function () { if (select.value) load(select.value); });
    });
  }

  return { init: init };
})();
