/**
 * League: shared helpers for the competition pages (Standings, Fixtures, Results, Competitions).
 * Competition picker, round headings, fixture rows, who may enter a result.
 */
var League = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;

  /** ?comp= from the address bar. */
  function compFromQuery() {
    return new URLSearchParams(window.location.search).get('comp') || '';
  }

  /** Keep ?comp= in the address bar (no reload) so the page can be shared or refreshed. */
  function setCompInQuery(compId) {
    var q = new URLSearchParams(window.location.search);
    if (compId) q.set('comp', compId);
    else q.delete('comp');
    var s = q.toString();
    window.history.replaceState(null, '', window.location.pathname + (s ? '?' + s : '') + window.location.hash);
  }

  /**
   * Fill a <select> with competitions and pick one: the ?comp= one, else the first current, else the first.
   * filter(c) limits the list (e.g. leagues only). Returns the chosen compId ('' when there are none).
   */
  function fillCompSelect(select, comps, filter) {
    var list = comps.filter(function (c) { return !c.archived && (!filter || filter(c)); });
    var wanted = compFromQuery();
    var chosen = '';
    if (list.some(function (c) { return c.compId === wanted; })) chosen = wanted;
    else {
      var cur = list.filter(function (c) { return c.isCurrent; })[0];
      chosen = cur ? cur.compId : (list[0] ? list[0].compId : '');
    }
    select.innerHTML = list.map(function (c) {
      return '<option value="' + esc(c.compId) + '"' + (c.compId === chosen ? ' selected' : '') + '>' +
        esc(c.name) + (c.isCurrent ? '' : ' (past)') + '</option>';
    }).join('');
    select.disabled = list.length < 2;
    return chosen;
  }

  function isBracket(comp) {
    return !!comp && comp.competitionType !== 'league';
  }

  /* ---------- rounds ---------- */

  var NAMED = { F: 'Final', WF: 'Winners final', LF: 'Losers final', GF: 'Grand final', 'GF-R': 'Grand final rematch' };

  /** The round a fixture belongs to, as { key, title, order } for grouping rows under headings. */
  function roundOf(f) {
    var code = String(f.roundLabel || '').trim();
    var m;
    if (f.stage === 'group' || /^\d+$/.test(code)) {
      var n = parseInt(code, 10);
      return { key: 'w' + code, title: f.roundName || (isNaN(n) ? (code || 'Unscheduled') : 'Week ' + n), order: isNaN(n) ? 9999 : n };
    }
    if (NAMED[code]) return { key: code, title: f.roundName || NAMED[code], order: { WF: 800, LF: 850, F: 900, GF: 900, 'GF-R': 950 }[code] };
    if ((m = code.match(/^L(64|32|16)-\d+$/i))) return { key: 'L' + m[1], title: 'Last ' + m[1], order: 100 - Number(m[1]) };
    if (/^QF\d+$/i.test(code)) return { key: 'QF', title: 'Quarter-finals', order: 200 };
    if (/^SF\d+$/i.test(code)) return { key: 'SF', title: 'Semi-finals', order: 300 };
    if ((m = code.match(/^W(\d+)-\d+$/i))) return { key: 'W' + m[1], title: 'Winners round ' + m[1], order: 100 + Number(m[1]) * 2 };
    if ((m = code.match(/^L(\d+)-\d+$/i))) return { key: 'LR' + m[1], title: 'Losers round ' + m[1], order: 101 + Number(m[1]) * 2 };
    if (/^CP-\d+$/i.test(code)) return { key: 'CP', title: f.roundName || 'Playoffs', order: 990 };
    return { key: 'x' + code, title: f.roundName || code || 'Other matches', order: 999 };
  }

  /** Group fixtures by round, rounds in play order and rows in their saved order. */
  function byRound(fixtures) {
    var map = {};
    var rounds = [];
    fixtures.forEach(function (f) {
      var r = roundOf(f);
      if (!map[r.key]) {
        map[r.key] = { key: r.key, title: r.title, order: r.order, fixtures: [] };
        rounds.push(map[r.key]);
      }
      map[r.key].fixtures.push(f);
    });
    rounds.sort(function (a, b) { return a.order - b.order || (a.title < b.title ? -1 : 1); });
    return rounds;
  }

  /* ---------- fixtures ---------- */

  function hasResult(f) {
    return f.scoreA !== null && f.scoreA !== undefined && f.scoreB !== null && f.scoreB !== undefined;
  }

  /** A real match: both players known and not a bye. */
  function isPlayable(f) {
    return !f.isBye && !!f.playerAId && !!f.playerBId;
  }

  /**
   * May the signed-in account enter or change this fixture's result? Approvers and club admins
   * always; a player only for their own match, and only when the club lets players post results.
   * (The server has the last word, e.g. on the result window.)
   */
  function canEnterResult(f, club) {
    if (!isPlayable(f)) return false;
    var clubId = club.clubId;
    if (AccountSession.isApprover(clubId)) return true;
    var me = AccountSession.playerFor(clubId);
    if (!me || !club.playerResults) return false;
    return me.playerId === f.playerAId || me.playerId === f.playerBId;
  }

  function myPlayerId(club) {
    var me = club && AccountSession.playerFor(club.clubId);
    return me ? me.playerId : '';
  }

  /**
   * One fixture row (CrossGuns style: A, score, B), with the result button when allowed.
   * opts: { club, showDate=true, showComp=false, showRound=false, groupName='', admin=false }
   */
  function fixtureRow(f, opts) {
    opts = opts || {};
    var played = hasResult(f);
    var aWon = played && f.scoreA > f.scoreB;
    var bWon = played && f.scoreB > f.scoreA;
    var me = myPlayerId(opts.club);
    var mine = me && (f.playerAId === me || f.playerBId === me);
    var nameA = f.playerAName || 'TBC';
    var nameB = f.isBye ? '' : (f.playerBName || 'TBC');
    var cls = 'fx' + (played ? ' fx--played' : '') + (mine ? ' fx--mine' : '') + (f.isBye ? ' fx--bye' : '') +
      (played && !f.resultApproved ? ' fx--pending' : '');
    var score = played
      ? '<span class="fx__score"><b>' + f.scoreA + '</b><span aria-hidden="true">&ndash;</span><span class="visually-hidden"> to </span><b>' + f.scoreB + '</b></span>'
      : '<span class="fx__score fx__score--empty">' + (f.isBye ? 'bye' : 'v') + '</span>';
    var meta = [];
    if (opts.showComp && f.compName) meta.push(esc(f.compName));
    if (opts.showDate !== false && f.matchDate) meta.push(esc(Formatters.formatDate(f.matchDate)));
    if (f.roundLabel && opts.showRound) meta.push(esc(roundOf(f).title));
    if (played && !f.resultApproved) meta.push('<span class="badge badge--brass">Awaiting approval</span>');

    var actions = '';
    if (opts.club && canEnterResult(f, opts.club)) {
      actions += '<button type="button" class="btn btn--small' + (played ? '' : ' btn--primary') + '" data-act="result" data-help="fixtures.result">' +
        (played ? 'Change' : 'Result') + '</button>';
    }
    if (opts.admin) {
      actions += '<button type="button" class="btn btn--small btn--quiet" data-act="edit-fixture" data-help="fixtures.edit">Edit</button>';
    }
    return '<li class="' + cls + '" data-fixture="' + esc(f.fixtureId) + '">' +
      '<span class="fx__a' + (aWon ? ' is-winner' : '') + (f.playerAId ? '' : ' is-tbc') + '">' + esc(nameA) + '</span>' +
      score +
      '<span class="fx__b' + (bWon ? ' is-winner' : '') + (f.playerBId || f.isBye ? '' : ' is-tbc') + '">' + esc(nameB) + '</span>' +
      (meta.length || opts.groupName
        ? '<span class="fx__info">' + (opts.groupName ? '<span class="fx__group">' + esc(opts.groupName) + '</span>' : '') +
          (meta.length ? '<span class="fx__meta">' + meta.join(' · ') + '</span>' : '') + '</span>'
        : '') +
      (actions ? '<span class="fx__actions">' + actions + '</span>' : '') +
      '</li>';
  }

  /** Score summary in words, e.g. "Best of 5 frames (first to 3)". */
  function bestOfText(bestOf, gameType) {
    var n = Number(bestOf) || 1;
    return 'Best of ' + n + ' ' + Formatters.frameWord(gameType, n !== 1) + (n > 1 ? ' (first to ' + Math.ceil(n / 2) + ')' : '');
  }

  /** "2 points a win and 1 a frame", for the standings key and the competitions list. */
  function scoringText(comp, gameType) {
    var parts = [];
    var fw = Formatters.frameWord(gameType || comp.gameType);
    parts.push(comp.pointsPerWin + ' point' + (comp.pointsPerWin === 1 ? '' : 's') + ' a win');
    if (comp.pointsPerFrame) parts.push(comp.pointsPerFrame + ' a ' + fw + ' won');
    return parts.join(' and ');
  }

  return {
    compFromQuery: compFromQuery,
    setCompInQuery: setCompInQuery,
    fillCompSelect: fillCompSelect,
    isBracket: isBracket,
    roundOf: roundOf,
    byRound: byRound,
    hasResult: hasResult,
    isPlayable: isPlayable,
    canEnterResult: canEnterResult,
    myPlayerId: myPlayerId,
    fixtureRow: fixtureRow,
    bestOfText: bestOfText,
    scoringText: scoringText
  };
})();
