/**
 * League: shared helpers for the competition pages (Standings, Fixtures, Results, Competitions).
 * Competition picker, round headings and match names, fixture rows, who may enter a result,
 * which bracket matches to show (the grand final rematch only when needed) and the champion.
 */
var League = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;

  /** ?comp= from the address bar. */
  function compFromQuery() {
    return new URLSearchParams(window.location.search).get('comp') || '';
  }

  /**
   * The competition last chosen in this club, kept per club on this device so Standings,
   * Fixtures, Results and Top Breaks open on it when the address has no ?comp=.
   */
  function rememberKey() {
    return 'alex.comp.' + (AppConfig.getClubId() || '');
  }

  function rememberedComp() {
    try { return localStorage.getItem(rememberKey()) || ''; } catch (e) { return ''; }
  }

  function rememberComp(compId) {
    if (!compId || !AppConfig.getClubId()) return;
    try { localStorage.setItem(rememberKey(), compId); } catch (e) {}
  }

  /** Keep ?comp= in the address bar (no reload) so the page can be shared or refreshed; remembers it too. */
  function setCompInQuery(compId) {
    rememberComp(compId);
    var q = new URLSearchParams(window.location.search);
    if (compId) q.set('comp', compId);
    else q.delete('comp');
    var s = q.toString();
    window.history.replaceState(null, '', window.location.pathname + (s ? '?' + s : '') + window.location.hash);
  }

  /**
   * Fill a <select> with competitions and pick one: the ?comp= one, else the one last chosen in
   * this club (when it is in the list), else the first current, else the first.
   * filter(c) limits the list (e.g. leagues only). Returns the chosen compId ('' when there are none).
   */
  function fillCompSelect(select, comps, filter) {
    var list = comps.filter(function (c) { return !c.archived && (!filter || filter(c)); });
    var has = function (id) { return !!id && list.some(function (c) { return c.compId === id; }); };
    var wanted = compFromQuery();
    var chosen = '';
    if (has(wanted)) chosen = wanted;
    else if (has(rememberedComp())) chosen = rememberedComp();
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

  /**
   * Whether a fixture passes the list filters shared by Fixtures and Results.
   * opts: { group: groupId or '', mine: your playerId or '' (only your matches) }
   */
  function matchFilter(f, opts) {
    if (opts.group && f.groupId !== opts.group) return false;
    if (opts.mine && f.playerAId !== opts.mine && f.playerBId !== opts.mine) return false;
    return true;
  }

  /** Knockout stages linked to a league (competitions whose parent it is), not archived. */
  function stagesOf(comps, leagueId) {
    return comps.filter(function (c) { return c.parentCompId === leagueId && !c.archived; });
  }

  /** Every match of a competition is played (and there is at least one). */
  function isFinished(c) {
    var total = c.matchCount != null ? c.matchCount : c.fixtureCount;
    return total > 0 && c.playedCount >= total;
  }

  /**
   * " · Knockout: <name>" links from a league to its stages, or " · League: <name>" from a stage to
   * its league, for the summary line on Standings, Fixtures and Results. page: where the link goes
   * for a league (stages always go to Fixtures, where the draw is).
   */
  function linkedCompsHtml(comps, comp, leaguePage) {
    if (!comp) return '';
    var byId = {};
    comps.forEach(function (c) { byId[c.compId] = c; });
    var link = function (label, c, page) {
      return ' · ' + label + ': <a href="' + esc(AppConfig.pageUrl(page, { comp: c.compId })) + '" data-help="league.linked">' + esc(c.name) + '</a>';
    };
    if (comp.competitionType === 'league') {
      return stagesOf(comps, comp.compId).map(function (k) { return link('Knockout', k, 'fixtures.html'); }).join('');
    }
    var parent = comp.parentCompId && byId[comp.parentCompId];
    return parent && !parent.archived ? link('League', parent, leaguePage || 'standings.html') : '';
  }

  /** A knockout or double elimination (drawn as a bracket). */
  function isBracket(comp) {
    return !!comp && (comp.competitionType === 'knockout' || comp.competitionType === 'double-eliminator');
  }

  /** A ladder (docs/plans/ladder.md): its matches are challenges; Standings shows the ladder. */
  function isLadder(comp) {
    return !!comp && comp.competitionType === 'ladder';
  }

  /** Competitions with a Standings page: leagues and ladders. */
  function hasStandings(comp) {
    return !!comp && (comp.competitionType === 'league' || comp.competitionType === 'ladder');
  }

  /* ---------- rounds ---------- */

  var NAMED = { F: 'Final', WF: 'Winners final', LF: 'Losers final', GF: 'Grand final', 'GF-R': 'Grand final rematch' };

  /**
   * The round a fixture belongs to, as { key, title, order, side } for grouping rows under headings.
   * side: 'winners' | 'losers' | 'final' | 'playoff' | '' (leagues and knockouts). compType tells a
   * double elimination's losers rounds (L1-2) from last-16 matches (L16-2: a knockout's, or a double
   * elimination's winners side, named like a knockout since feedback-2026-12-19 item 6).
   */
  function roundOf(f, compType) {
    var code = String(f.roundLabel || '').trim();
    var de = compType === 'double-eliminator';
    var m;
    if (f.stage === 'ladder') return { key: 'ladder', title: 'Challenges', order: 0, side: '' };
    if (f.stage === 'group' || /^\d+$/.test(code)) {
      var n = parseInt(code, 10);
      return { key: 'w' + code, title: f.roundName || (isNaN(n) ? (code || 'Unscheduled') : 'Week ' + n), order: isNaN(n) ? 9999 : n };
    }
    if (NAMED[code]) {
      var side = code === 'WF' ? 'winners' : code === 'LF' ? 'losers' : de ? 'final' : '';
      return { key: code, title: f.roundName || NAMED[code], order: { WF: 800, LF: 850, F: 900, GF: 900, 'GF-R': 950 }[code], side: side };
    }
    // A double elimination's winners side is named like a knockout (feedback-2026-12-19 item 6):
    // L64/L32/L16-n, QF, SF, placed by winners round so the losers rounds fall in between.
    if (de && (m = code.match(/^(?:L(64|32|16)-\d+|(QF|SF)\d+)$/i))) {
      var size = m[1] ? Number(m[1]) / 2 : (m[2].toUpperCase() === 'QF' ? 4 : 2);
      var r = winnersRoundNo(f, size);
      var title = m[1] ? 'Winners last ' + m[1] : m[2].toUpperCase() === 'QF' ? 'Winners quarter-finals' : 'Winners semi-finals';
      return { key: m[1] ? 'L' + m[1] : m[2].toUpperCase(), title: title, order: 100 + r * 2, side: 'winners' };
    }
    if (de && (m = code.match(/^L(\d+)-\d+$/i))) return { key: 'LR' + m[1], title: 'Losers round ' + m[1], order: 101 + Number(m[1]) * 2, side: 'losers' };
    if ((m = code.match(/^L(64|32|16)-\d+$/i))) return { key: 'L' + m[1], title: 'Last ' + m[1], order: 100 - Number(m[1]), side: '' };
    if (/^QF\d+$/i.test(code)) return { key: 'QF', title: 'Quarter-finals', order: 200, side: '' };
    if (/^SF\d+$/i.test(code)) return { key: 'SF', title: 'Semi-finals', order: 300, side: '' };
    if ((m = code.match(/^W(\d+)-\d+$/i))) return { key: 'W' + m[1], title: winnersRoundTitle(f, Number(m[1])), order: 100 + Number(m[1]) * 2, side: 'winners' };
    if ((m = code.match(/^L(\d+)-\d+$/i))) return { key: 'LR' + m[1], title: 'Losers round ' + m[1], order: 101 + Number(m[1]) * 2, side: 'losers' };
    if (/^CP-\d+$/i.test(code)) return { key: 'CP:' + (f.roundName || ''), title: f.roundName || 'Playoff', order: 990, side: 'playoff' };
    return { key: 'x' + code, title: f.roundName || code || 'Other matches', order: 999, side: '' };
  }

  /**
   * Highest winners round (W{n}-m) seen per competition, from the fixture lists the pages load
   * (byRound and visibleFixtures note them). In a double elimination that round is the winners
   * semi-finals (the winners final, WF, follows it) and the one before it the quarter-finals.
   */
  var topWinnersRound = {};
  // The biggest named winners round per competition, in matches (L16 = 8, QF = 4, SF = 2), and the
  // last one noted (for a code looked up without its competition, e.g. an empty place).
  var widestRound = {};
  var lastWidest = 0;

  function noteDraw(fixtures) {
    (fixtures || []).forEach(function (f) {
      var code = String(f.roundLabel || '');
      var m = code.match(/^W(\d+)-\d+$/i);
      if (m && f.compId) topWinnersRound[f.compId] = Math.max(topWinnersRound[f.compId] || 0, Number(m[1]));
      m = code.match(/^(?:L(64|32|16)-\d+|(QF|SF)\d+)$/i);
      if (m && f.compId) {
        var size = m[1] ? Number(m[1]) / 2 : (m[2].toUpperCase() === 'QF' ? 4 : 2);
        widestRound[f.compId] = Math.max(widestRound[f.compId] || 0, size);
        lastWidest = widestRound[f.compId];
      }
    });
  }

  /** Winners round number of a named round with `size` matches: the widest round is round 1. */
  function winnersRoundNo(f, size) {
    var widest = Math.max(size, (f.compId && widestRound[f.compId]) || lastWidest || size);
    return Math.round(Math.log(widest / size) / Math.LN2) + 1;
  }

  function winnersRoundTitle(f, n) {
    var top = topWinnersRound[f.compId] || 0;
    if (top && n === top) return 'Winners semi-finals';
    if (top > 1 && n === top - 1) return 'Winners quarter-finals';
    return 'Winners round ' + n;
  }

  /** One match's own name: "Week 3", "Quarter-final 2", "Winners semi-final 1", "Losers round 1, match 3", "Third place". */
  function matchTitle(f, compType) {
    var code = String(f.roundLabel || '').trim();
    var r = roundOf(f, compType);
    var m;
    if (f.stage === 'ladder') return 'Challenge';
    if (r.side === 'playoff' || NAMED[code] || r.key.charAt(0) === 'w') return r.title;
    if ((m = code.match(/^(QF|SF)(\d+)$/i))) return (r.side === 'winners' ? 'Winners ' : '') + (m[1].toUpperCase() === 'QF' ? (r.side === 'winners' ? 'quarter-final ' : 'Quarter-final ') : (r.side === 'winners' ? 'semi-final ' : 'Semi-final ')) + m[2];
    if ((m = code.match(/-(\d+)$/)) && /-finals$/.test(r.title)) return r.title.replace(/s$/, '') + ' ' + m[1];
    if ((m = code.match(/-(\d+)$/))) return r.title + ', match ' + m[1];
    return r.title;
  }

  /** Group fixtures by round, rounds in play order and rows in their saved order. */
  function byRound(fixtures, compType) {
    noteDraw(fixtures);
    var map = {};
    var rounds = [];
    fixtures.forEach(function (f) {
      var r = roundOf(f, compType);
      if (!map[r.key]) {
        map[r.key] = { key: r.key, title: r.title, order: r.order, side: r.side, fixtures: [] };
        rounds.push(map[r.key]);
      }
      map[r.key].fixtures.push(f);
    });
    rounds.sort(function (a, b) { return a.order - b.order || (a.title < b.title ? -1 : 1); });
    rounds.forEach(function (r) { r.fixtures.sort(function (a, b) { return a.sortOrder - b.sortOrder; }); });
    return rounds;
  }

  /**
   * The fixtures worth showing: drops the double-elimination grand final rematch (GF-R) unless
   * the grand final was won by the player who came through the losers side (side B).
   */
  function visibleFixtures(fixtures) {
    noteDraw(fixtures);
    var gf = fixtures.filter(function (f) { return f.roundLabel === 'GF'; })[0];
    var rematch = !!gf && hasResult(gf) && gf.scoreB > gf.scoreA;
    return fixtures.filter(function (f) { return f.roundLabel !== 'GF-R' || rematch; });
  }

  /** Winner of a played match: { playerId, playerName } or null. */
  function winnerOf(f) {
    if (!f || !hasResult(f) || f.scoreA === f.scoreB) return null;
    return f.scoreA > f.scoreB ? { playerId: f.playerAId, playerName: f.playerAName } : { playerId: f.playerBId, playerName: f.playerBName };
  }

  /** The champion of a knockout or double elimination once its final is decided, else null. */
  function champion(comp, fixtures) {
    var by = function (code) { return fixtures.filter(function (f) { return f.roundLabel === code; })[0]; };
    if (comp.competitionType === 'knockout') return winnerOf(by('F'));
    if (comp.competitionType === 'double-eliminator') {
      var gf = by('GF');
      if (!gf || !hasResult(gf)) return null;
      return gf.scoreA > gf.scoreB ? winnerOf(gf) : winnerOf(by('GF-R'));
    }
    return null;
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

  /** A player's name as a link to their player page. */
  function playerLink(playerId, name) {
    if (!playerId) return esc(name);
    return '<a class="player-link" href="' + esc(AppConfig.pageUrl('player.html', { player: playerId })) + '" data-help="chrome.playerLink">' + esc(name) + '</a>';
  }

  function myPlayerId(club) {
    var me = club && AccountSession.playerFor(club.clubId);
    return me ? me.playerId : '';
  }

  /** Find a time, on the viewer's own unplayed match: whose turn it is to pick a time. */
  function findTimeBadge(f, me) {
    var s = f.schedule;
    if (!s || s.status !== 'open' || hasResult(f) || !me || (f.playerAId !== me && f.playerBId !== me)) return '';
    return s.turnPlayerId === me
      ? '<span class="badge badge--brass" data-help="fixtures.findTurn">Your turn to pick a time</span>'
      : '<span class="badge" data-help="fixtures.findTurn">Arranging a time</span>';
  }

  /**
   * One fixture row (CrossGuns style: A, score, B). When the viewer may enter the result, the v
   * (or the score) is the result button.
   * opts: { club, showDate=true, showComp=false, showRound=false, compType, groupName='', admin=false,
   *   handicaps: { playerId: value } when the competition uses handicaps,
   *   cameFrom=false: on the losers side, the match a player dropped from after their name }
   */
  function fixtureRow(f, opts) {
    opts = opts || {};
    var played = hasResult(f);
    var aWon = played && f.scoreA > f.scoreB;
    var bWon = played && f.scoreB > f.scoreA;
    var me = myPlayerId(opts.club);
    var mine = me && (f.playerAId === me || f.playerBId === me);
    var nameA = f.playerAName || 'TBC';
    var nameB = f.isBye ? 'Bye' : (f.playerBName || 'TBC');
    var hcA = sideHandicapText(f, 'a', opts.handicaps);
    var hcB = sideHandicapText(f, 'b', opts.handicaps);
    var fromA = opts.cameFrom ? cameFromHtml(f, 'a', opts.compType) : '';
    var fromB = opts.cameFrom ? cameFromHtml(f, 'b', opts.compType) : '';
    var cls = 'fx' + (played ? ' fx--played' : '') + (mine ? ' fx--mine' : '') + (f.isBye ? ' fx--bye' : '') +
      (played && !f.resultApproved ? ' fx--pending' : '');
    // Where the viewer may enter the result, the v (or the score once played) is the button.
    var canEnter = !!(opts.club && canEnterResult(f, opts.club));
    var scoreInner = played
      ? '<b>' + f.scoreA + '</b><span aria-hidden="true">&ndash;</span><span class="visually-hidden"> to </span><b>' + f.scoreB + '</b>'
      : 'v';
    var scoreCls = 'fx__score' + (played ? '' : ' fx__score--empty');
    // A bye keeps the v in its place, shown as an inactive button (nothing to enter).
    // opts.editTap (club admin, competition's Fixtures tab): the v or score opens the fixture's edit dialog instead.
    // On the Fixtures tab a bye's v opens the edit dialog too, where it can only be deleted (feedback 2026-12-17).
    var score = f.isBye && opts.editTap
      ? '<button type="button" class="' + scoreCls + ' fx__score--btn fx__score--bye" data-act="edit-fixture" data-help="fixtures.editBye"' +
        ' aria-label="' + esc('Bye: ' + nameA + '. Delete this bye match') + '">v</button>'
      : f.isBye
      ? '<button type="button" class="' + scoreCls + ' fx__score--btn fx__score--off" disabled aria-label="Bye: no match to play">v</button>'
      : opts.editTap
      ? '<button type="button" class="' + scoreCls + ' fx__score--btn" data-act="edit-fixture" data-help="fixtures.editTap"' +
        ' aria-label="' + esc('Edit fixture: ' + nameA + ' v ' + nameB) + '">' + scoreInner + '</button>'
      : canEnter
      ? '<button type="button" class="' + scoreCls + ' fx__score--btn" data-act="result" data-help="fixtures.result"' +
        ' aria-label="' + esc((played ? 'Change the result: ' : 'Enter the result: ') + nameA + ' v ' + nameB) + '">' + scoreInner + '</button>'
      : '<span class="' + scoreCls + '">' + scoreInner + '</span>';
    var meta = [];
    if (opts.showComp && f.compName) meta.push(esc(f.compName));
    // An agreed time (Find a time, or set on the competition's Fixtures tab) shows even where dates are left out.
    if (f.matchDate && (opts.showDate !== false || f.matchTime)) meta.push(esc(Formatters.matchWhen(f.matchDate, f.matchTime)));
    if (f.roundLabel && opts.showRound) meta.push(esc(matchTitle(f, opts.compType)));
    if (opts.extraMeta) meta.push(esc(opts.extraMeta));   // e.g. "Best of 5" on the Fixtures tab when a match differs from its round
    if (f.ladder) meta.push(ladderMeta(f, played));
    if (played && !f.resultApproved) meta.push('<span class="badge badge--brass">Awaiting approval</span>');
    var turn = findTimeBadge(f, me);
    if (turn) meta.push(turn);

    // opts.swapTap (club admin, competition's Fixtures tab): a placed player's name is a button to replace or
    // swap them (not a bye, not once played). A place filled from another match ("Winner of", "Loser of")
    // is a button to swap it with another such place in its round (feedback-2026-12-19 item 5).
    var sideName = function (side, name) {
      var pid = side === 'a' ? f.playerAId : f.playerBId;
      var slot = side === 'a' ? f.slotA : f.slotB;
      if (opts.swapTap && !played && slot && /^(wo|lo):/.test(slot)) {
        return '<button type="button" class="fx__swap" data-act="swap-place" data-side="' + side + '" data-help="fixtures.swapPlace"' +
          ' aria-label="' + esc('Swap the place ' + name) + '">' + esc(name) + '</button>';
      }
      if (!opts.swapTap || played || !pid || slot) return esc(name);
      return '<button type="button" class="fx__swap" data-act="swap-player" data-side="' + side + '" data-help="fixtures.swap"' +
        ' aria-label="' + esc('Replace or swap ' + name) + '">' + esc(name) + '</button>';
    };
    var actions = '';
    if (opts.admin) {
      actions += '<button type="button" class="btn btn--small btn--quiet" data-act="edit-fixture" data-help="fixtures.edit">Edit</button>';
    }
    if (opts.extraActions) actions += opts.extraActions;   // e.g. a ladder challenge's Award and Withdraw
    return '<li class="' + cls + '" data-fixture="' + esc(f.fixtureId) + '">' +
      '<span class="fx__a' + (aWon ? ' is-winner' : '') + (f.playerAId ? '' : ' is-tbc') + '">' + sideName('a', nameA) + hcA + fromA + '</span>' +
      score +
      '<span class="fx__b' + (bWon ? ' is-winner' : '') + (f.isBye ? ' is-bye' : (f.playerBId ? '' : ' is-tbc')) + '">' + sideName('b', nameB) + hcB + fromB + '</span>' +
      (meta.length || opts.groupName
        ? '<span class="fx__info">' + (opts.groupName ? '<span class="fx__group">' + esc(opts.groupName) + '</span>' : '') +
          (meta.length ? '<span class="fx__meta">' + meta.join(' · ') + '</span>' : '') + '</span>'
        : '') +
      (actions ? '<span class="fx__actions">' + actions + '</span>' : '') +
      '</li>';
  }

  /**
   * A ladder challenge's line: the places when it was made ("7th v 5th"), then the deadline while
   * open ("play by Tue 19 Jan", or overdue), or "Awarded" for a club admin's decision.
   */
  function ladderMeta(f, played) {
    var l = f.ladder;
    var bits = [Formatters.ordinal(l.challengerPos) + ' v ' + Formatters.ordinal(l.defenderPos)];
    if (played) {
      if (l.awarded) bits.push('<span class="badge" data-help="ladder.awarded">Awarded</span>');
    } else {
      var today = Formatters.todayIso();
      bits.push(l.playBy < today
        ? '<span class="badge badge--suspended" data-help="ladder.overdue">Overdue since ' + esc(Formatters.weekdayDate(Formatters.addDaysIso(l.playBy, 1))) + '</span>'
        : '<span data-help="ladder.playBy">Play by ' + esc(Formatters.weekdayDate(l.playBy)) + '</span>');
    }
    return bits.filter(Boolean).join(' · ');
  }

  /** " +14" after a name for a handicap value; '' for none. */
  function handicapValueText(v) {
    if (v === undefined || v === null || v === '') return '';
    var n = Number(v);
    return ' <span class="hc" title="Handicap">' + (n > 0 ? '+' + n : String(n)) + '</span>';
  }

  /** " (+14)" after a name when the competition shows handicaps and the player has one (today's). */
  function handicapText(handicaps, playerId) {
    if (!handicaps || !playerId) return '';
    return handicapValueText(handicaps[playerId]);
  }

  /**
   * A fixture side's handicap: as on the match date when the server sent it (handicapA/B, in a
   * handicapped competition), else today's from the handicaps map.
   */
  function sideHandicapText(f, which, handicaps) {
    var key = which === 'a' ? 'handicapA' : 'handicapB';
    if (f[key] !== undefined) return handicapValueText(f[key]);
    return handicapText(handicaps, which === 'a' ? f.playerAId : f.playerBId);
  }

  /**
   * " (L16-4)" for a player's first match on the losers side of a double elimination: the winners
   * side match they lost (feedback-2026-12-31 item 2). That place keeps its "loser of" slot once
   * filled; later losers side matches are fed by winners. '' anywhere else.
   */
  function cameFromHtml(f, which, compType, cls) {
    var slot = (which === 'a' ? f.slotA : f.slotB) || '';
    var pid = which === 'a' ? f.playerAId : f.playerBId;
    if (compType !== 'double-eliminator' || !pid || slot.indexOf('lo:') !== 0 || roundOf(f, compType).side !== 'losers') return '';
    return ' <span class="came-from' + (cls ? ' ' + cls : '') + '" data-help="fixtures.cameFrom">(' + esc(slot.slice(3)) + ')</span>';
  }

  /** Score summary in words, e.g. "Best of 5 frames". */
  function bestOfText(bestOf, gameType) {
    var n = Number(bestOf) || 1;
    return 'Best of ' + n + ' ' + Formatters.frameWord(gameType, n !== 1);
  }

  /**
   * How a league scores, leaving out any part worth 0: "2 points per win", "1 point per frame won",
   * or "2 points per win and 1 per frame won". For the Standings heading and the competitions list.
   */
  function scoringText(comp, gameType) {
    var fw = Formatters.frameWord(gameType || comp.gameType);
    var win = Number(comp.pointsPerWin) || 0;
    var frame = Number(comp.pointsPerFrame) || 0;
    var pts = function (n) { return n + ' point' + (n === 1 ? '' : 's'); };
    if (win && frame) return pts(win) + ' per win and ' + frame + ' per ' + fw + ' won';
    if (frame) return pts(frame) + ' per ' + fw + ' won';
    if (win) return pts(win) + ' per win';
    return 'No league points';
  }

  return {
    compFromQuery: compFromQuery,
    rememberedComp: rememberedComp,
    setCompInQuery: setCompInQuery,
    fillCompSelect: fillCompSelect,
    isBracket: isBracket,
    isLadder: isLadder,
    hasStandings: hasStandings,
    roundOf: roundOf,
    findTimeBadge: findTimeBadge,
    byRound: byRound,
    matchTitle: matchTitle,
    visibleFixtures: visibleFixtures,
    winnerOf: winnerOf,
    champion: champion,
    hasResult: hasResult,
    isPlayable: isPlayable,
    canEnterResult: canEnterResult,
    myPlayerId: myPlayerId,
    fixtureRow: fixtureRow,
    handicapText: handicapText,
    handicapValueText: handicapValueText,
    sideHandicapText: sideHandicapText,
    cameFromHtml: cameFromHtml,
    bestOfText: bestOfText,
    scoringText: scoringText,
    matchFilter: matchFilter,
    playerLink: playerLink,
    stagesOf: stagesOf,
    isFinished: isFinished,
    linkedCompsHtml: linkedCompsHtml
  };
})();
