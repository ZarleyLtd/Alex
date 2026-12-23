/**
 * player.html?player=<id>: one player in this club. Their competitions (not archived) with their
 * record and, in a league, their place; their matches still to play and played (tap to enter or
 * change a result, as on Fixtures); their best breaks; their handicaps with the history.
 * Reached from names on Standings, Top Breaks and Handicaps, Players (View) and the account
 * menu (My page). Everything comes from existing reads: getPlayers, getPlayerComps,
 * getPlayerFixtures, getCompetitions, getStandings (per league), getTopBreaks (player=), getHandicaps.
 */
var PlayerPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var playerId = '';
  var compsById = {};
  var fixtures = [];

  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'];
    var v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  /** Played, won, lost, drawn and frames for and against, from this player's side of each match. */
  function record(list) {
    var r = { played: 0, won: 0, lost: 0, drawn: 0, framesFor: 0, framesAgainst: 0 };
    list.forEach(function (f) {
      if (!League.hasResult(f) || f.isBye) return;
      var mine = f.playerAId === playerId ? f.scoreA : f.scoreB;
      var theirs = f.playerAId === playerId ? f.scoreB : f.scoreA;
      r.played++;
      r.framesFor += mine;
      r.framesAgainst += theirs;
      if (mine > theirs) r.won++;
      else if (mine < theirs) r.lost++;
      else r.drawn++;
    });
    return r;
  }

  function recordText(r, comp) {
    var fw = Formatters.frameWord(comp.gameType, true);
    if (!r.played) return 'No matches played yet';
    return 'Played ' + r.played + ' · won ' + r.won + (r.drawn ? ' · drawn ' + r.drawn : '') + ' · lost ' + r.lost +
      ' · ' + fw + ' ' + r.framesFor + '–' + r.framesAgainst;
  }

  /** "Group A · 2nd of 6" or "Joint 2nd of 6" from the league table ("5th of 12 on the ladder" from a ladder), or '' when not in it. */
  function placeText(standings) {
    if (standings && standings.players) {
      var at = standings.players.filter(function (p) { return p.playerId === playerId; })[0];
      return at ? ordinal(at.position) + ' of ' + standings.players.length + ' on the ladder' : '';
    }
    var groups = (standings && standings.groups) || [];
    for (var i = 0; i < groups.length; i++) {
      var rows = groups[i].rows || [];
      for (var j = 0; j < rows.length; j++) {
        if (rows[j].playerId !== playerId) continue;
        var pos = rows[j].position || j + 1;
        return (groups.length > 1 ? groups[i].name + ' · ' : '') + (rows[j].tied ? 'Joint ' : '') + ordinal(pos) + ' of ' + rows.length;
      }
    }
    return '';
  }

  function compsSection(comps, standingsById) {
    if (!comps.length) return '<section class="section card"><h2>Competitions</h2><p class="muted">Not playing in any competition.</p></section>';
    return '<section class="section card player__comps" data-help="player.comps"><h2>Competitions</h2><ul class="admin-rows">' +
      comps.map(function (c) {
        var mine = fixtures.filter(function (f) { return f.compId === c.compId; });
        var league = League.hasStandings(c);
        var place = league ? placeText(standingsById[c.compId]) : '';
        var page = league ? 'standings.html' : 'fixtures.html';
        return '<li class="admin-row"><div class="admin-row__main">' +
          '<a class="admin-row__name" href="' + esc(AppConfig.pageUrl(page, { comp: c.compId })) + '">' + esc(c.name) + '</a>' +
          (c.isCurrent ? ' <span class="badge">Current</span>' : '') +
          '<span class="admin-row__meta">' + esc([Formatters.compTypeLabel(c.competitionType), Formatters.gameLabel(c.gameType)].concat(place ? [place] : []).join(' · ')) + '</span>' +
          '<span class="admin-row__meta">' + esc(recordText(record(mine), c)) + '</span>' +
          '</div></li>';
      }).join('') + '</ul></section>';
  }

  function row(f) {
    var comp = compsById[f.compId] || {};
    return League.fixtureRow(f, { club: club, showComp: true, showDate: true, showRound: true, compType: comp.competitionType });
  }

  function matchesSection() {
    var visible = [];
    var byComp = {};
    fixtures.forEach(function (f) { (byComp[f.compId] = byComp[f.compId] || []).push(f); });
    Object.keys(byComp).forEach(function (id) { visible = visible.concat(League.visibleFixtures(byComp[id])); });
    var toPlay = visible.filter(function (f) { return !League.hasResult(f) && !f.isBye; })
      .sort(function (a, b) { return (a.matchDate || '9999') < (b.matchDate || '9999') ? -1 : (a.matchDate || '9999') > (b.matchDate || '9999') ? 1 : 0; });
    var played = visible.filter(League.hasResult)
      .sort(function (a, b) {
        var ka = (a.matchDate || '') + (a.resultPostedAt || '');
        var kb = (b.matchDate || '') + (b.resultPostedAt || '');
        return ka < kb ? 1 : ka > kb ? -1 : 0;
      });
    var list = function (title, items, help) {
      return '<section class="section" data-help="' + help + '"><h2 class="round__title">' + esc(title) +
        ' <span class="round__count">' + items.length + '</span></h2>' +
        (items.length ? '<ul class="fx-list">' + items.map(row).join('') + '</ul>' : '<p class="muted">None.</p>') + '</section>';
    };
    return list('Still to play', toPlay, 'player.toPlay') + list('Played', played, 'player.played');
  }

  function breaksSection(breaks) {
    if (!breaks.length) return '';
    return '<section class="section card standings" data-help="player.breaks"><h2 class="player__breaks-title">Best breaks</h2><div class="table-scroll"><table class="st st--breaks">' +
      '<thead><tr><th scope="col" class="st__pts">Break</th><th class="st__name" scope="col">Against</th>' +
      '<th class="st__name st__wide" scope="col">Competition</th><th scope="col">Date</th></tr></thead><tbody>' +
      breaks.map(function (b) {
        return '<tr><td class="st__pts">' + esc(b.value) + '</td><td class="st__name">' + esc(b.opponentName) + '</td>' +
          '<td class="st__name st__wide">' + esc(b.compName) + '</td><td>' + esc(b.matchDate ? Formatters.formatDate(b.matchDate) : '') + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';
  }

  function handicapsSection(res) {
    var latest = (res.latest || []).filter(function (h) { return h.playerId === playerId; });
    var history = (res.handicaps || []).filter(function (h) { return h.playerId === playerId; });
    if (!history.length) return '';
    var signed = function (n) { return n > 0 ? '+' + n : String(n); };
    return '<section class="section card" data-help="player.handicaps"><h2>Handicaps</h2>' +
      (latest.length
        ? '<p>' + latest.map(function (h) {
            return esc(Formatters.gameLabel(h.gameType)) + ' <span class="hc">' + esc(signed(h.handicap)) + '</span>';
          }).join(' · ') + '</p>'
        : '') +
      (history.length <= latest.length ? '' : '<h3 class="player__sub">History</h3><ul class="admin-rows">' + history.map(function (h) {
        return '<li class="admin-row"><div class="admin-row__main"><span class="admin-row__name">' +
          esc(Formatters.gameLabel(h.gameType)) + ' ' + esc(signed(h.handicap)) + '</span>' +
          '<span class="admin-row__meta">From ' + esc(Formatters.formatDate(h.effectiveDate)) + (h.reason ? ' · ' + esc(h.reason) : '') + '</span></div></li>';
      }).join('') + '</ul>') +
      '<p class="muted small"><a href="' + esc(AppConfig.pageUrl('handicaps.html')) + '">All handicaps</a></p></section>';
  }

  function load() {
    var body = document.getElementById('player-body');
    return Promise.all([
      ApiClient.get('getPlayers'),
      ApiClient.get('getPlayerComps', { playerId: playerId }),
      ApiClient.get('getPlayerFixtures', { playerId: playerId }),
      ApiClient.get('getCompetitions'),
      ApiClient.get('getTopBreaks', { player: playerId, limit: 10 }),
      ApiClient.get('getHandicaps')
    ]).then(function (r) {
      var player = (r[0].players || []).filter(function (p) { return p.playerId === playerId; })[0];
      if (!player) {
        body.innerHTML = '<p class="notice notice--warn">That player isn\'t in this club.</p>';
        return;
      }
      compsById = {};
      (r[3].competitions || []).forEach(function (c) { compsById[c.compId] = c; });
      fixtures = r[2].fixtures || [];
      var comps = (r[1].competitions || []).filter(function (c) { return !c.archived; })
        .map(function (c) { return compsById[c.compId] || c; });
      var me = League.myPlayerId(club) === playerId;
      document.getElementById('player-name').innerHTML = esc(player.playerName) +
        (me ? ' <span class="badge">You</span>' : '') +
        (player.active ? '' : ' <span class="badge badge--suspended">Retired</span>');
      document.title = player.playerName + ' · Alex';
      var leagues = comps.filter(League.hasStandings);
      return Promise.all(leagues.map(function (c) {
        return ApiClient.get(League.isLadder(c) ? 'getLadder' : 'getStandings', { comp: c.compId }).catch(function () { return null; });
      })).then(function (tables) {
        var standingsById = {};
        leagues.forEach(function (c, i) { standingsById[c.compId] = tables[i]; });
        body.innerHTML = compsSection(comps, standingsById) + matchesSection() +
          breaksSection(r[4].breaks || []) + handicapsSection(r[5]);
      });
    }).catch(function (err) {
      body.innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
    });
  }

  function onClick(ev) {
    var btn = ev.target.closest('button[data-act="result"]');
    if (!btn) return;
    var id = btn.closest('[data-fixture]').getAttribute('data-fixture');
    var f = fixtures.filter(function (x) { return x.fixtureId === id; })[0];
    var comp = f && compsById[f.compId];
    if (f && comp) ResultDialog.open({ fixture: f, competition: comp, club: club, onSaved: load });
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      playerId = new URLSearchParams(window.location.search).get('player') || '';
      var body = document.getElementById('player-body');
      if (!/^[0-9a-f-]{36}$/i.test(playerId)) {
        body.innerHTML = '<p class="notice notice--warn">No player chosen. Tap a name on Standings, Top breaks or Handicaps.</p>';
        return;
      }
      body.addEventListener('click', onClick);
      window.addEventListener(AccountSession.EVENT_NAME, function () { load(); });
      load();
    });
  }

  return { init: init };
})();
