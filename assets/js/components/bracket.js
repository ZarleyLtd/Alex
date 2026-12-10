/**
 * Bracket: draws a knockout or double-elimination draw as columns of match boxes, one column
 * per round (winners side, losers side and finals for a double elimination), with custom
 * playoffs and the champion after it. Boxes carry data-fixture; where the viewer may enter the
 * result, each name row is a data-act="result" button, so the page's click handler serves both views.
 * Bracket.html({ competition, fixtures, club, handicaps }) -> HTML string.
 * Bracket.drawLines(container) then draws the connector lines, as in ierne-snooker: from each
 * match to the name it feeds (its "winner of" slot) in a later round. They are redrawn when the
 * window resizes.
 * On a phone (narrow screen) each draw shows one round at a time: the columns snap into place,
 * and a bar above names the round in view with ‹ and › to move between rounds (CSS shows the
 * bar only on narrow screens; the wiring below is shared by every draw on the page).
 */
var Bracket = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;

  function shortDate(iso) {
    return Formatters.formatDayMonth(iso);
  }

  function side(f, which, me, hcs, canEnter) {
    var pid = which === 'a' ? f.playerAId : f.playerBId;
    var name = which === 'a' ? f.playerAName : (f.isBye ? 'Bye' : f.playerBName);
    var score = which === 'a' ? f.scoreA : f.scoreB;
    var other = which === 'a' ? f.scoreB : f.scoreA;
    var played = League.hasResult(f);
    var cls = 'bx__side' +
      (played && score > other ? ' is-winner' : '') +
      (played && score < other ? ' is-loser' : '') +
      (!pid ? ' is-tbc' : '') +
      (pid && pid === me ? ' is-me' : '');
    var slot = which === 'a' ? f.slotA : f.slotB;
    // data-from: the match whose winner fills this side. data-direct: a player placed here with no
    // slot (a bye's winner), linked to the earlier match they were in.
    var data = ' data-side="' + which + '"' + (pid ? ' data-pid="' + esc(pid) + '"' : '') +
      (slot && slot.indexOf('wo:') === 0 ? ' data-from="' + esc(slot.slice(3)) + '"' : '') +
      (!slot && pid ? ' data-direct' : '');
    var inner = '<span class="bx__name">' + esc(name || 'TBC') + League.sideHandicapText(f, which, hcs) + '</span>' +
      '<span class="bx__score">' + (played ? esc(score) : '') + '</span>';
    // Where the viewer may enter the result, either name is the button.
    if (canEnter) {
      return '<button type="button" class="' + cls + ' bx__side--btn"' + data + ' data-act="result" data-help="fixtures.result"' +
        ' aria-label="' + esc((played ? 'Change the result: ' : 'Enter the result: ') + (f.playerAName || 'TBC') + ' v ' + (f.playerBName || 'TBC')) + '">' +
        inner + '</button>';
    }
    return '<div class="' + cls + '"' + data + '>' + inner + '</div>';
  }

  function box(f, opts) {
    var me = League.myPlayerId(opts.club);
    var played = League.hasResult(f);
    var isCp = /^CP-/i.test(f.roundLabel || '');
    var NAMED = { F: 'Final', WF: 'Winners final', LF: 'Losers final', GF: 'Grand final', 'GF-R': 'Grand final rematch' };
    var head = isCp ? (f.roundName || 'Playoff') : (NAMED[f.roundLabel] || f.roundLabel);
    var date = shortDate(f.matchDate);
    var canEnter = !!(opts.club && League.canEnterResult(f, opts.club));
    var mine = me && (f.playerAId === me || f.playerBId === me);
    return '<div class="bx' + (played ? ' is-played' : '') + (f.isBye ? ' is-bye' : '') + (mine ? ' is-mine' : '') +
      (played && !f.resultApproved ? ' is-pending' : '') + '" data-fixture="' + esc(f.fixtureId) + '" data-code="' + esc(f.roundLabel || '') + '" title="' + esc(League.matchTitle(f, opts.competition.competitionType)) + '">' +
      '<div class="bx__head"><span>' + esc(head) + '</span>' + (date ? '<span>' + esc(date) + '</span>' : '') + '</div>' +
      side(f, 'a', me, opts.handicaps, canEnter) + side(f, 'b', me, opts.handicaps, canEnter) +
      (played && !f.resultApproved ? '<div class="bx__note">Awaiting approval</div>' : '') +
      '</div>';
  }

  function columns(rounds, opts) {
    var nav = rounds.length > 1
      ? '<div class="bracket-nav" data-help="fixtures.roundNav">' +
        '<button type="button" class="bracket-nav__btn" data-bracket-step="-1" aria-label="Previous round" disabled>&lsaquo;</button>' +
        '<span class="bracket-nav__title" aria-live="polite">' + esc(rounds[0].title) + '</span>' +
        '<button type="button" class="bracket-nav__btn" data-bracket-step="1" aria-label="Next round">&rsaquo;</button></div>'
      : '';
    return '<div class="bracket-wrap">' + nav + '<div class="bracket" tabindex="0" aria-label="Draw">' + rounds.map(function (r) {
      return '<div class="bracket__col" data-title="' + esc(r.title) + '"><h3 class="bracket__title">' + esc(r.title) + '</h3>' +
        '<div class="bracket__matches">' + r.fixtures.map(function (f) { return box(f, opts); }).join('') + '</div></div>';
    }).join('') + '</div></div>';
  }

  /* ---------- round by round on phones ---------- */

  /** Index of the round column nearest the draw's left edge. */
  function roundInView(bracket) {
    var cols = bracket.querySelectorAll('.bracket__col');
    var left = bracket.getBoundingClientRect().left;
    var best = 0;
    var bestGap = Infinity;
    for (var i = 0; i < cols.length; i++) {
      var gap = Math.abs(cols[i].getBoundingClientRect().left - left);
      if (gap < bestGap) { bestGap = gap; best = i; }
    }
    return best;
  }

  /** Bring the bar's round name and buttons in line with the round in view. */
  function syncNav(bracket) {
    var wrap = bracket.parentNode;
    var nav = wrap && wrap.querySelector('.bracket-nav');
    if (!nav) return;
    var cols = bracket.querySelectorAll('.bracket__col');
    var i = roundInView(bracket);
    nav.querySelector('.bracket-nav__title').textContent = cols[i] ? cols[i].getAttribute('data-title') : '';
    nav.querySelector('[data-bracket-step="-1"]').disabled = i <= 0;
    nav.querySelector('[data-bracket-step="1"]').disabled = i >= cols.length - 1;
  }

  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-bracket-step]');
    if (!btn) return;
    var bracket = btn.closest('.bracket-wrap').querySelector('.bracket');
    var cols = bracket.querySelectorAll('.bracket__col');
    var i = Math.max(0, Math.min(cols.length - 1, roundInView(bracket) + Number(btn.getAttribute('data-bracket-step'))));
    if (!cols[i]) return;
    var x = cols[i].getBoundingClientRect().left - bracket.getBoundingClientRect().left + bracket.scrollLeft;
    bracket.scrollTo({ left: x, behavior: 'smooth' });
  });

  // Swiping the draw: follow the round in view (scroll doesn't bubble, so listen in the capture phase).
  var navFrame = 0;
  document.addEventListener('scroll', function (ev) {
    var el = ev.target;
    if (!el || !el.classList || !el.classList.contains('bracket')) return;
    cancelAnimationFrame(navFrame);
    navFrame = requestAnimationFrame(function () { syncNav(el); });
  }, true);

  function section(title, rounds, opts) {
    if (!rounds.length) return '';
    return '<section class="bracket-section">' + (title ? '<h2 class="bracket-section__title">' + esc(title) + '</h2>' : '') +
      columns(rounds, opts) + '</section>';
  }

  function html(opts) {
    var comp = opts.competition;
    var list = League.visibleFixtures(opts.fixtures || []);
    var rounds = League.byRound(list, comp.competitionType);
    var pick = function (sides) { return rounds.filter(function (r) { return sides.indexOf(r.side) !== -1; }); };
    var champ = League.champion(comp, list);
    var out = '';
    if (champ) {
      out += '<p class="champion"><span class="champion__label">Champion</span> <strong>' + esc(champ.playerName) + '</strong></p>';
    }
    if (comp.competitionType === 'double-eliminator') {
      out += section('Winners side', pick(['winners']), opts) +
        section('Losers side', pick(['losers']), opts) +
        section('Finals', pick(['final']), opts);
    } else {
      out += section('', pick(['']), opts);
    }
    var playoffs = pick(['playoff']);
    if (playoffs.length) {
      out += '<section class="bracket-section"><h2 class="bracket-section__title">Playoffs</h2><div class="bracket bracket--loose">' +
        playoffs.map(function (r) { return r.fixtures.map(function (f) { return box(f, opts); }).join(''); }).join('') + '</div></section>';
    }
    return out || '<p class="muted">No matches in the draw yet.</p>';
  }

  /* ---------- connector lines ---------- */

  var SVG_NS = 'http://www.w3.org/2000/svg';

  /** The nearest match left of `target` in this bracket that `pid` played in. */
  function earlierBoxOf(bracket, pid, target) {
    var left = target.getBoundingClientRect().left;
    var best = null;
    var bestRight = -Infinity;
    bracket.querySelectorAll('.bx').forEach(function (b) {
      if (!b.querySelector('[data-pid="' + pid + '"]')) return;
      var r = b.getBoundingClientRect().right;
      if (r < left && r > bestRight) { best = b; bestRight = r; }
    });
    return best;
  }

  /** Lines inside one .bracket: from a match's right edge, between its two names, to the name it feeds. */
  function linesFor(bracket) {
    var old = bracket.querySelector('.bracket__lines');
    if (old) old.remove();
    var base = bracket.getBoundingClientRect();
    if (base.width < 1) return;
    var ox = bracket.scrollLeft - base.left;
    var oy = bracket.scrollTop - base.top;
    var boxes = {};
    bracket.querySelectorAll('.bx[data-code]').forEach(function (b) { boxes[b.getAttribute('data-code')] = b; });
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'bracket__lines');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', String(bracket.scrollWidth));
    svg.setAttribute('height', String(bracket.scrollHeight));
    var count = 0;
    bracket.querySelectorAll('[data-from], [data-direct]').forEach(function (target) {
      var from = target.hasAttribute('data-from')
        ? boxes[target.getAttribute('data-from')]
        : earlierBoxOf(bracket, target.getAttribute('data-pid'), target);
      if (!from) return;
      var fromRect = from.getBoundingClientRect();
      var toRect = target.getBoundingClientRect();
      if (toRect.left <= fromRect.right) return;   // only forwards, to a later round
      var split = from.querySelector('[data-side="a"]');
      var x1 = fromRect.right + ox;
      var y1 = (split ? split.getBoundingClientRect().bottom : fromRect.top + fromRect.height / 2) + oy;
      var x2 = toRect.left + ox;
      var y2 = toRect.top + toRect.height / 2 + oy;
      var xm = x1 + Math.max(8, (x2 - x1) / 2);
      var path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', 'M' + x1 + ' ' + y1 + 'H' + xm + 'V' + y2 + 'H' + x2);
      if (from.classList.contains('is-played')) path.setAttribute('class', 'is-done');
      svg.appendChild(path);
      count++;
    });
    if (count) bracket.insertBefore(svg, bracket.firstChild);
  }

  function drawLines(container) {
    (container || document).querySelectorAll('.bracket:not(.bracket--loose)').forEach(linesFor);
  }

  // Redraw when the layout changes: window size, and web fonts arriving after the first draw.
  var redrawTimer = null;
  function redrawAll() {
    clearTimeout(redrawTimer);
    redrawTimer = setTimeout(function () { drawLines(document); }, 120);
  }
  window.addEventListener('resize', redrawAll);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redrawAll);

  return { html: html, drawLines: drawLines };
})();
