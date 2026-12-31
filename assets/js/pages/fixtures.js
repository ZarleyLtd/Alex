/**
 * fixtures.html: a competition's matches. Knockouts and double eliminations open on the drawn
 * bracket (Bracket), with a List view; leagues list matches by week with filters (group, played
 * or not, my matches). Players, approvers and club admins enter results from here
 * (ResultDialog) by tapping the v or a name. Adding, editing and deleting fixtures is on the
 * club admins' competition Fixtures tab (competitions.html, components/fixture-admin.js), so this page has no admin buttons.
 * A ladder lists its open challenges instead (played ones are on Results), soonest deadline first:
 * the challenger can withdraw one, and a club admin can call one off or award an overdue one.
 */
var FixturesPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var data = null;      // getFixtures response
  var view = 'draw';    // brackets: 'draw' or 'list'
  var comps = [];       // getCompetitions, for links between a league and its knockout stage

  function isAdmin() {
    return AccountSession.isClubAdmin(club.clubId);
  }

  function find(fixtureId) {
    return (data.fixtures || []).filter(function (f) { return f.fixtureId === fixtureId; })[0] || null;
  }

  /* ---------- render ---------- */

  function filtered() {
    var group = document.getElementById('group-filter').value;
    var show = document.getElementById('show-filter').value;
    var mine = document.getElementById('mine-filter').checked ? League.myPlayerId(club) : '';
    return League.visibleFixtures(data.fixtures || []).filter(function (f) {
      if (!League.matchFilter(f, { group: group, mine: mine })) return false;
      if (show === 'open' && (League.hasResult(f) || f.isBye)) return false;
      if (show === 'played' && !League.hasResult(f)) return false;
      return true;
    });
  }

  /**
   * "Not playing this week": in a league with the setting on, the group's players (everyone with
   * a fixture in the group) who have no match in this week. Groups without a match that week are skipped.
   */
  function sitOutsHtml(round, comp, groupNames, manyGroups) {
    if (comp.competitionType !== 'league' || comp.showSitOuts === false) return '';
    var gsel = document.getElementById('group-filter').value;
    var all = (data.fixtures || []).filter(function (f) { return !f.isBye && (!gsel || f.groupId === gsel); });
    var groups = {};
    all.forEach(function (f) {
      var g = groups[f.groupId] || (groups[f.groupId] = { players: {}, playing: {}, hasRound: false });
      if (f.playerAId) g.players[f.playerAId] = f.playerAName;
      if (f.playerBId) g.players[f.playerBId] = f.playerBName;
    });
    var thisRound = League.byRound(all, comp.competitionType).filter(function (r) { return r.key === round.key; })[0];
    if (!thisRound) return '';
    thisRound.fixtures.forEach(function (f) {
      var g = groups[f.groupId];
      g.hasRound = true;
      if (f.playerAId) g.playing[f.playerAId] = true;
      if (f.playerBId) g.playing[f.playerBId] = true;
    });
    var me = League.myPlayerId(club);
    var parts = [];
    Object.keys(groups).forEach(function (gid) {
      var g = groups[gid];
      if (!g.hasRound) return;
      var out = Object.keys(g.players).filter(function (pid) { return !g.playing[pid]; }).map(function (pid) {
        return { pid: pid, name: g.players[pid] || '' };
      }).sort(function (a, b) { return a.name.localeCompare(b.name); });
      if (!out.length) return;
      parts.push((manyGroups && groupNames[gid] ? esc(groupNames[gid]) + ': ' : '') + out.map(function (p) {
        return p.pid === me ? '<strong>' + esc(p.name) + '</strong>' : esc(p.name);
      }).join(', '));
    });
    return parts.length
      ? '<p class="round__sitout" data-help="fixtures.sitOuts">Not playing this week: ' + parts.join('; ') + '</p>'
      : '';
  }

  /** A ladder challenge's buttons: Withdraw for the challenger; Award (once overdue) and Call off for club admins. */
  function ladderActions(f) {
    var me = League.myPlayerId(club);
    var out = '';
    var overdue = f.ladder && f.ladder.playBy < Formatters.todayIso();
    if (isAdmin() && overdue) {
      out += '<button type="button" class="btn btn--small btn--save" data-act="ladder-award" data-winner="' + esc(f.playerAId) + '" data-help="ladder.award">Award to ' + esc(f.playerAName) + '</button>' +
        '<button type="button" class="btn btn--small btn--save" data-act="ladder-award" data-winner="' + esc(f.playerBId) + '" data-help="ladder.award">Award to ' + esc(f.playerBName) + '</button>';
    }
    if (isAdmin()) out += '<button type="button" class="btn btn--small btn--quiet" data-act="ladder-cancel" data-help="ladder.cancel">Call off</button>';
    else if (me && me === f.playerAId) out += '<button type="button" class="btn btn--small btn--quiet" data-act="ladder-cancel" data-help="ladder.withdraw">Withdraw</button>';
    return out;
  }

  function renderLadder(box, comp) {
    var mine = document.getElementById('mine-filter').checked ? League.myPlayerId(club) : '';
    var list = (data.fixtures || []).filter(function (f) {
      return !League.hasResult(f) && League.matchFilter(f, { mine: mine });
    }).sort(function (a, b) {
      var x = a.ladder ? a.ladder.playBy : '', y = b.ladder ? b.ladder.playBy : '';
      return x < y ? -1 : x > y ? 1 : 0;
    });
    var standings = '<a href="' + esc(AppConfig.pageUrl('standings.html', { comp: comp.compId })) + '">ladder on Standings</a>';
    if (!list.length) {
      box.innerHTML = '<p class="muted">No open challenges. Make one from the ' + standings + '. Played challenges are on <a href="' +
        esc(AppConfig.pageUrl('results.html', { comp: comp.compId })) + '">Results</a>.</p>';
      return;
    }
    box.innerHTML = '<section class="round"><h2 class="round__title">Open challenges</h2>' +
      '<p class="muted small">The challenger is on the left. Tap the v to enter the result or to find a time. New challenges are made from the ' + standings + '.</p>' +
      '<ul class="fx-list">' + list.map(function (f) {
        return League.fixtureRow(f, { club: club, showDate: true, compType: comp.competitionType, handicaps: data.handicaps, extraActions: ladderActions(f) });
      }).join('') + '</ul></section>';
  }

  function render() {
    var box = document.getElementById('fixtures-body');
    var comp = data.competition;
    if (!comp) {
      box.innerHTML = '<p class="muted">No competitions yet.</p>';
      return;
    }
    if (League.isLadder(comp)) { renderLadder(box, comp); return; }
    var all = data.fixtures || [];
    if (!all.length) {
      box.innerHTML = '<p class="muted">No fixtures yet.' +
        (isAdmin() ? ' Make them on the <a href="' + esc(AppConfig.pageUrl('competitions.html', { comp: comp.compId })) + '">Competitions</a> page.' : '') + '</p>';
      return;
    }
    if (League.isBracket(comp) && view === 'draw') {
      box.innerHTML = Bracket.html({ competition: comp, fixtures: all, club: club, handicaps: data.handicaps });
      Bracket.drawLines(box);
      return;
    }
    var list = filtered();
    if (!list.length) {
      box.innerHTML = '<p class="muted">No matches fit these filters.</p>';
      return;
    }
    var groupNames = {};
    (data.groups || []).forEach(function (g) { groupNames[g.groupId] = g.name; });
    var manyGroups = !League.isBracket(comp) && (data.groups || []).length > 1 && !document.getElementById('group-filter').value;
    box.innerHTML = League.byRound(list, comp.competitionType).map(function (r) {
      return '<section class="round">' +
        '<h2 class="round__title">' + esc(r.title) + '</h2>' +
        '<ul class="fx-list">' + r.fixtures.map(function (f) {
          return League.fixtureRow(f, { club: club, showDate: false, cameFrom: true, compType: comp.competitionType, handicaps: data.handicaps, groupName: manyGroups ? groupNames[f.groupId] : '' });
        }).join('') + '</ul>' + sitOutsHtml(r, comp, groupNames, manyGroups) + '</section>';
    }).join('');
  }

  function renderSummary() {
    var comp = data.competition;
    var el = document.getElementById('comp-summary');
    if (!comp) { el.textContent = ''; return; }
    var all = League.visibleFixtures(data.fixtures || []).filter(function (f) { return !f.isBye; });
    var played = all.filter(League.hasResult).length;
    if (League.isLadder(comp)) {
      var open = all.length - played;
      el.innerHTML = esc([Formatters.compTypeLabel(comp.competitionType), Formatters.gameLabel(comp.gameType),
        League.bestOfText(comp.bestOf, comp.gameType)].join(' · ')) + ' · ' + open + ' open challenge' + (open === 1 ? '' : 's') +
        ' · <a href="' + esc(AppConfig.pageUrl('standings.html', { comp: comp.compId })) + '">Ladder</a>' +
        ' · <a href="' + esc(AppConfig.pageUrl('results.html', { comp: comp.compId })) + '">Results</a>';
      return;
    }
    el.innerHTML = esc([Formatters.compTypeLabel(comp.competitionType), Formatters.gameLabel(comp.gameType),
      League.bestOfText(comp.bestOf, comp.gameType)].join(' · ')) +
      (all.length ? ' · ' + played + ' of ' + all.length + ' played' : '') +
      (comp.competitionType === 'league'
        ? ' · <a href="' + esc(AppConfig.pageUrl('standings.html', { comp: comp.compId })) + '">Standings</a>'
        : '') +
      League.linkedCompsHtml(comps, comp, 'fixtures.html');
  }

  function renderFilters() {
    var comp = data.competition;
    var groups = comp && !League.isBracket(comp) ? (data.groups || []) : [];
    var gsel = document.getElementById('group-filter');
    var keep = gsel.value;
    gsel.innerHTML = '<option value="">All groups</option>' + groups.map(function (g) {
      return '<option value="' + esc(g.groupId) + '"' + (g.groupId === keep ? ' selected' : '') + '>' + esc(g.name) + '</option>';
    }).join('');
    document.getElementById('group-filter-wrap').hidden = groups.length < 2;
    var bracket = League.isBracket(comp);
    var drawView = bracket && view === 'draw';
    var toggle = document.getElementById('view-toggle');
    toggle.hidden = !bracket;
    Array.prototype.forEach.call(toggle.querySelectorAll('button'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === view));
    });
    var ladder = League.isLadder(comp);
    document.getElementById('show-filter-wrap').hidden = drawView || ladder;
    var me = League.myPlayerId(club);
    var mineWrap = document.getElementById('mine-wrap');
    var inIt = me && (data.fixtures || []).some(function (f) { return f.playerAId === me || f.playerBId === me; });
    mineWrap.hidden = !inIt || drawView;
    if (!inIt) document.getElementById('mine-filter').checked = false;
    var manage = document.getElementById('fixtures-manage');
    // A ladder has no Fixtures tab: its challenges are run from here and from Standings.
    manage.hidden = !(comp && isAdmin()) || ladder;
    if (comp) manage.href = AppConfig.pageUrl('competitions.html', { comp: comp.compId, tab: 'fixtures' });
  }

  function load(compId) {
    League.setCompInQuery(compId);
    return ApiClient.get('getFixtures', compId ? { comp: compId } : null)
      .then(function (res) {
        data = res;
        renderFilters();
        renderSummary();
        render();
      })
      .catch(function (err) {
        document.getElementById('fixtures-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
  }

  function reload() {
    return load(data && data.competition ? data.competition.compId : '');
  }

  /**
   * Opened without ?comp= on a league whose matches are all played: open its knockout stage
   * instead, when that has fixtures. An address with ?comp= is always respected.
   */
  function finishedLeagueStage(chosen, asked) {
    if (asked) return '';
    var league = comps.filter(function (c) { return c.compId === chosen; })[0];
    if (!league || league.competitionType !== 'league' || !League.isFinished(league)) return '';
    var stage = League.stagesOf(comps, league.compId).filter(function (k) { return k.fixtureCount > 0; })[0];
    return stage ? stage.compId : '';
  }

  /* ---------- Find a time link ---------- */

  /**
   * A shared Find a time link (?find=<fixtureId>): open it for that match (Connect first when
   * signed out). The parameter is taken out of the address so a reload doesn't reopen it.
   */
  function openFindFromLink() {
    var q = new URLSearchParams(location.search);
    var id = q.get('find');
    if (!id || typeof FindTime === 'undefined') return;
    q.delete('find');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q.toString() : '') + location.hash);
    AccountSession.ready().then(function () {
      FindTime.open({ club: club, fixtureId: id, onChanged: reload });
    });
  }

  /* ---------- wiring ---------- */

  /** Award (club admin, overdue), Call off (club admin) or Withdraw (the challenger) a ladder challenge. */
  function onLadderAction(btn, f) {
    var act = btn.getAttribute('data-act');
    var award = act === 'ladder-award';
    var winner = award ? (btn.getAttribute('data-winner') === f.playerAId ? f.playerAName : f.playerBName) : '';
    var withdraw = !award && !isAdmin();
    ConfirmDialog.show({
      title: award ? 'Award it to ' + winner + '?' : withdraw ? 'Withdraw your challenge?' : 'Call off this challenge?',
      message: award
        ? f.playerAName + ' v ' + f.playerBName + ' wasn\'t played in time. ' + winner + ' gets it as a walkover, and the ladder moves now as if they had won.'
        : (withdraw ? 'Your challenge to ' + f.playerBName + ' is taken off. ' : f.playerAName + ' v ' + f.playerBName + ' is taken off. ') + 'Nobody moves on the ladder.',
      confirmLabel: award ? 'Award it' : withdraw ? 'Withdraw' : 'Call it off',
      danger: !award
    }).then(function (yes) {
      if (!yes) return;
      var call = award
        ? ApiClient.post('awardChallenge', { fixtureId: f.fixtureId, winnerId: btn.getAttribute('data-winner') })
        : ApiClient.post('cancelChallenge', { fixtureId: f.fixtureId });
      WorkingIndicator.withWorking(call, 'Saving…')
        .then(function () { BriefMessage.show(award ? 'Awarded' : withdraw ? 'Withdrawn' : 'Called off', document.body, { durationMs: 1400 }); return reload(); })
        .catch(function (err) { BriefMessage.show(err.message || String(err), document.body, { durationMs: 2600 }); });
    });
  }

  function onListClick(ev) {
    var ladderBtn = ev.target.closest('button[data-act^="ladder-"]');
    if (ladderBtn) {
      var row = ladderBtn.closest('[data-fixture]');
      var lf = row && find(row.getAttribute('data-fixture'));
      if (lf) onLadderAction(ladderBtn, lf);
      return;
    }
    var btn = ev.target.closest('button[data-act="result"]');
    if (!btn) return;
    var li = btn.closest('[data-fixture]');
    var f = li && find(li.getAttribute('data-fixture'));
    if (f) ResultDialog.open({ fixture: f, competition: data.competition, club: club, onSaved: reload });
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      var select = document.getElementById('comp-select');
      document.getElementById('fixtures-body').addEventListener('click', onListClick);
      ['group-filter', 'show-filter', 'mine-filter'].forEach(function (id) {
        document.getElementById(id).addEventListener('change', render);
      });
      document.getElementById('view-toggle').addEventListener('click', function (ev) {
        var b = ev.target.closest('button[data-view]');
        if (!b || b.getAttribute('data-view') === view) return;
        view = b.getAttribute('data-view');
        renderFilters();
        render();
      });
      window.addEventListener(AccountSession.EVENT_NAME, function () { if (data) { renderFilters(); render(); } });
      openFindFromLink();

      ApiClient.get('getCompetitions').then(function (res) {
        comps = res.competitions || [];
        var asked = !!League.compFromQuery();
        var chosen = League.fillCompSelect(select, comps);
        chosen = finishedLeagueStage(chosen, asked) || chosen;
        select.value = chosen;
        select.hidden = !chosen;
        select.addEventListener('change', function () { load(select.value); });
        if (!chosen) {
          document.getElementById('fixtures-body').innerHTML = '<p class="muted">No competitions yet.</p>';
          document.getElementById('fixture-filters').hidden = true;
          return;
        }
        return load(chosen);
      }).catch(function (err) {
        document.getElementById('fixtures-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
    });
  }

  return { init: init };
})();
