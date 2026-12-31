/**
 * LadderView: a ladder competition on the Standings page (docs/plans/ladder.md), from getLadder.
 * Top to bottom: the ladder with a Challenge button (or the reason why not) beside each player the
 * viewer may challenge, the position chart (one player's place over the season, with a
 * second player to compare), Prizes, Days at the top, the other awards the ladder gives, and how the ladder works.
 * Challenge opens a dialog; once sent, a share screen gives the message for the other player
 * (Share, WhatsApp, Copy), with a Find a time link, as Find a time does. Club admins can make a
 * challenge for any player.
 *
 *   LadderView.render(box, data, { club, onChanged })
 */
var LadderView = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var ord = Formatters.ordinal;
  var day = Formatters.weekdayDate;

  var CROWN = '<svg class="ladder__crown" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5L3 7z"/></svg>';

  var state = null;   // { box, data, club, onChanged, chartPlayer, comparePlayer ('' for none) }

  function nameOf(id) {
    var p = state.data.players.filter(function (x) { return x.playerId === id; })[0];
    return p ? p.playerName : '';
  }

  function openOf(id) {
    return state.data.challenges.filter(function (c) {
      return (c.status === 'open' || c.status === 'overdue') && (c.challengerId === id || c.defenderId === id);
    });
  }

  /** Why a player can't challenge someone now, from the server's code. own: said to the challenger. */
  function reasonText(r, challengerId, defenderId, own) {
    var rules = state.data.rules;
    var ch = own ? 'You' : nameOf(challengerId);
    var many = rules.maxOpen === 1 ? 'a challenge' : rules.maxOpen + ' challenges';
    switch (r.code) {
      case 'not-started': return 'The ladder starts ' + day(r.date);
      case 'over': return 'The season is over';
      case 'own-open': return own ? 'You have ' + many + ' open' : ch + ' has ' + many + ' open';
      case 'their-open': return 'Has ' + many + ' open';
      case 'protected': return 'Protected until ' + day(r.date);
      case 'again': return (own ? 'You' : ch) + ' played them: again from ' + day(r.date);
      default: return 'Not now';
    }
  }

  function eligibleFor(challengerId) {
    return (state.data.eligibility || {})[challengerId] || [];
  }

  /* ---------- sections ---------- */

  /** The position chart: one or two players' places day by day, with prize dates and today marked. */
  function chartHtml() {
    var d = state.data;
    if (!d.players.length) return '';
    var me = League.myPlayerId(state.club);
    var onLadder = function (id) { return d.players.some(function (p) { return p.playerId === id; }); };
    if (!state.chartPlayer || !onLadder(state.chartPlayer)) state.chartPlayer = onLadder(me) ? me : d.players[0].playerId;
    if (state.comparePlayer && (!onLadder(state.comparePlayer) || state.comparePlayer === state.chartPlayer)) state.comparePlayer = '';
    return '<section class="section card ladder-chart" data-help="ladder.chart">' +
      '<h2>Ladder position</h2><div class="ladder-chart__picks">' +
      '<label class="ladder-chart__pick"><span class="visually-hidden">Player</span><select class="field__input js-chart-player" data-help="ladder.chartPlayer">' +
      chartOptions(state.chartPlayer, state.comparePlayer) + '</select></label>' +
      '<label class="ladder-chart__pick ladder-chart__pick--compare"><span class="visually-hidden">Compare with</span><select class="field__input js-chart-compare" data-help="ladder.chartCompare">' +
      '<option value="">Compare with…</option>' + chartOptions(state.comparePlayer, state.chartPlayer) + '</select></label></div>' +
      '<svg class="ladder-chart__svg js-chart" viewBox="0 0 600 220" role="img" aria-label="' + esc(chartLabel()) + '">' + chartSvg() + '</svg>' +
      '</section>';
  }

  /** The players for one of the chart's lists; the one chosen in the other list can't be picked. */
  function chartOptions(selected, taken) {
    return state.data.players.map(function (p) {
      return '<option value="' + esc(p.playerId) + '"' + (p.playerId === selected ? ' selected' : '') +
        (p.playerId === taken ? ' disabled' : '') + '>' + esc(p.playerName) + '</option>';
    }).join('');
  }

  function chartLabel() {
    return 'Ladder position over the season: ' + nameOf(state.chartPlayer) +
      (state.comparePlayer ? ' and ' + nameOf(state.comparePlayer) : '');
  }

  function chartSvg() {
    var d = state.data;
    var W = 600, H = 220, l = 38, r = 12, t = 12, b = 26;
    var n = Math.max(2, d.players.length);
    var start = d.seasonStart;
    var endsOn = d.competition.endsOn;
    var end = endsOn && endsOn > d.today ? endsOn : d.today;
    if (end <= start) end = Formatters.addDaysIso(start, 1);
    var span = Formatters.daysBetweenIso(start, end);
    var clip = function (date) { return date < start ? start : date > end ? end : date; };
    var x = function (date) { return l + (W - l - r) * Formatters.daysBetweenIso(start, clip(date)) / span; };
    var y = function (p) { return t + (H - t - b) * (p - 1) / (n - 1); };
    var g = '';
    [1, Math.ceil(n / 2), n].forEach(function (p, i, all) {
      if (i && p === all[i - 1]) return;
      g += '<line x1="' + l + '" x2="' + (W - r) + '" y1="' + y(p) + '" y2="' + y(p) + '" class="ladder-chart__grid"/>' +
        '<text x="' + (l - 6) + '" y="' + (y(p) + 4) + '" text-anchor="end" class="ladder-chart__label">' + ord(p) + '</text>';
    });
    (d.prizes || []).forEach(function (p) {
      if (p.date < start || p.date > end) return;
      var px = x(p.date);
      g += '<line x1="' + px + '" x2="' + px + '" y1="' + t + '" y2="' + (H - b) + '" class="ladder-chart__prize"><title>' + esc(p.name) + '</title></line>';
    });
    g += '<text x="' + l + '" y="' + (H - 8) + '" class="ladder-chart__label">' + esc(Formatters.formatDayMonth(start)) + '</text>' +
      '<text x="' + (W - r) + '" y="' + (H - 8) + '" text-anchor="end" class="ladder-chart__label">' + esc(Formatters.formatDayMonth(end)) + '</text>';
    var tx = x(d.today);
    g += '<line x1="' + tx + '" x2="' + tx + '" y1="' + t + '" y2="' + (H - b) + '" class="ladder-chart__today"/>';
    var line = function (playerId, cls) {
      var path = '';
      (d.history || []).forEach(function (h) {
        if (h.date > d.today) return;
        var p = h.order.indexOf(playerId) + 1;
        if (!p) return;
        var X = x(h.date).toFixed(1);
        var Y = y(p).toFixed(1);
        path += path ? ' H' + X + ' V' + Y : 'M' + X + ' ' + Y;
      });
      return path ? '<path d="' + path + ' H' + tx.toFixed(1) + '" class="ladder-chart__line' + cls + '"/>' : '';
    };
    if (state.comparePlayer) g += line(state.comparePlayer, ' ladder-chart__line--compare');
    return g + line(state.chartPlayer, '');
  }

  /** The labels under a player's name: days at the top, open challenges, protection. */
  function chipsHtml(p) {
    var d = state.data;
    var chips = [];
    if (d.rules.mostDays && p.daysAtTop) chips.push('<span class="chip chip--days" data-help="ladder.daysChip">' + p.daysAtTop + ' day' + (p.daysAtTop === 1 ? '' : 's') + ' at the top</span>');
    openOf(p.playerId).forEach(function (c) {
      var other = c.challengerId === p.playerId ? c.defenderName : c.challengerName;
      var late = c.status === 'overdue';
      chips.push('<a class="chip ' + (late ? 'chip--late' : 'chip--open') + '" data-help="ladder.openChip" href="' +
        esc(AppConfig.pageUrl('fixtures.html', { comp: d.competition.compId })) + '">' +
        (c.challengerId === p.playerId ? 'Challenging ' : 'Challenged by ') + esc(other) + ' · ' +
        (late ? 'overdue' : 'by ' + esc(Formatters.formatDayMonth(c.playBy))) + '</a>');
    });
    if (p.protectedUntil) chips.push('<span class="chip chip--safe" data-help="ladder.protectedChip">Protected until ' + esc(Formatters.formatDayMonth(p.protectedUntil)) + '</span>');
    return chips.length ? '<span class="ladder__chips">' + chips.join('') + '</span>' : '';
  }

  function ladderHtml() {
    var d = state.data;
    var me = League.myPlayerId(state.club);
    var mine = d.players.filter(function (p) { return p.playerId === me; })[0];
    var admin = AccountSession.isClubAdmin(state.club.clubId);
    var targets = {};
    if (mine) eligibleFor(me).forEach(function (e) { targets[e.defenderId] = e; });
    var hint = mine
      ? 'You are ' + ord(mine.position) + '. You can challenge anyone up to ' + d.rules.range + ' place' + (d.rules.range === 1 ? '' : 's') + ' above you.'
      : d.players.length ? 'Players challenge anyone up to ' + d.rules.range + ' place' + (d.rules.range === 1 ? '' : 's') + ' above them.' : '';
    var rows = [];
    var lineDone = false;
    d.players.forEach(function (p, i) {
      var e = targets[p.playerId];
      if (e && !lineDone) {
        rows.push('<li class="ladder__range" aria-hidden="true">You can challenge</li>');
        lineDone = true;
      }
      var act = '';
      if (e && e.ok) {
        act = '<button type="button" class="btn btn--small btn--save" data-act="challenge" data-player="' + esc(p.playerId) + '" data-help="ladder.challenge">Challenge</button>';
      } else if (e) {
        act = '<span class="ladder__why" data-help="ladder.why">' + esc(reasonText(e, me, p.playerId, true)) + '</span>';
      }
      var cls = 'ladder__row' + (i === 0 ? ' is-top' : '') + (p.playerId === me ? ' is-me' : '') + (e ? ' in-range' : '');
      rows.push('<li class="' + cls + '" data-player="' + esc(p.playerId) + '">' +
        '<span class="ladder__pos">' + p.position + '</span>' +
        '<span class="ladder__main"><span class="ladder__name">' + (i === 0 ? CROWN : '') + League.playerLink(p.playerId, p.playerName) +
        (p.handicap != null ? League.handicapValueText(p.handicap) : '') + (p.playerId === me ? ' <span class="muted small">(you)</span>' : '') + '</span>' +
        chipsHtml(p) + '</span>' +
        '<span class="ladder__act">' + act + '</span></li>');
    });
    return '<section class="section card ladder" data-help="ladder.list">' +
      '<div class="manage__head"><h2>The ladder</h2>' +
      (admin && d.players.length > 1 ? '<button type="button" class="btn btn--small" data-act="challenge-for" data-help="ladder.challengeFor">Challenge for a player</button>' : '') +
      '</div>' +
      (hint ? '<p class="muted small">' + esc(hint) + '</p>' : '') +
      (d.players.length
        ? '<ol class="ladder__list">' + rows.join('') + '</ol>'
        : '<p class="muted">Nobody is on the ladder yet.' + (admin ? ' Add players on the competition\'s Players tab.' : '') + '</p>') +
      '</section>';
  }

  function prizesHtml() {
    var d = state.data;
    var items = (d.prizes || []).map(function (p) {
      var left = Formatters.daysBetweenIso(d.today, p.date);
      return '<li class="ladder-prize' + (p.past ? ' is-won' : '') + '">' +
        '<span class="ladder-prize__name"><b>' + esc(p.name) + '</b><span class="muted small">' + esc(Formatters.formatDate(p.date)) +
        (p.past ? '' : left === 0 ? ' · today' : ' · in ' + left + ' day' + (left === 1 ? '' : 's')) + '</span></span>' +
        '<span class="ladder-prize__who">' + (p.playerId ? '<b>' + esc(nameOf(p.playerId) || '') + '</b>' : '<b>&mdash;</b>') +
        '<span class="muted small">' + (p.past ? 'won' : 'if it ended today') + '</span></span></li>';
    });
    if (d.rules.mostDays) {
      var best = (d.awards.mostDays || [])[0];
      var over = d.competition.endsOn && d.competition.endsOn < d.today;
      items.push('<li class="ladder-prize' + (over ? ' is-won' : '') + '">' +
        '<span class="ladder-prize__name"><b>Most days at the top</b><span class="muted small">Over the season' +
        (d.competition.endsOn ? ', to ' + esc(Formatters.formatDate(d.competition.endsOn)) : '') + '</span></span>' +
        '<span class="ladder-prize__who"><b>' + (best ? esc(nameOf(best.playerId)) : '&mdash;') + '</b>' +
        '<span class="muted small">' + (best ? best.days + ' day' + (best.days === 1 ? '' : 's') + (over ? '' : ' so far') : '') + '</span></span></li>');
    }
    if (!items.length) return '';
    return '<section class="section card" data-help="ladder.prizes"><h2>Prizes</h2><ul class="ladder-prizes">' + items.join('') + '</ul></section>';
  }

  function barsHtml(list, value, label) {
    var max = list.length ? Math.max(1, value(list[0])) : 1;
    return '<ul class="ladder-bars">' + list.map(function (x) {
      return '<li><span class="ladder-bars__name">' + esc(nameOf(x.playerId)) + '</span>' +
        '<span class="ladder-bars__bar"><i style="width:' + Math.max(4, Math.round(Math.max(0, value(x)) / max * 100)) + '%"></i></span>' +
        '<span class="ladder-bars__n">' + esc(label(x)) + '</span></li>';
    }).join('') + '</ul>';
  }

  function daysHtml() {
    var d = state.data;
    var list = d.players.filter(function (p) { return p.daysAtTop > 0; })
      .sort(function (a, b) { return b.daysAtTop - a.daysAtTop; });
    return '<section class="section card" data-help="ladder.days"><h2>Days at the top</h2>' +
      '<p class="muted small">Each day goes to whoever was at the top at the end of it.</p>' +
      (list.length ? barsHtml(list, function (p) { return p.daysAtTop; }, function (p) { return p.daysAtTop + ' d'; }) : '<p class="muted">Nobody yet.</p>') +
      '</section>';
  }

  function awardsHtml() {
    var d = state.data;
    var html = '';
    if (d.rules.climber && (d.awards.climber || []).length) {
      html += '<h3 class="ladder-awards__title">Biggest climber</h3>' + barsHtml(d.awards.climber, function (x) { return x.gain; }, function (x) {
        return ord(x.from) + ' → ' + ord(x.to) + ' (' + (x.gain > 0 ? '+' : '') + x.gain + ')';
      });
    }
    if (d.rules.mostPlayed && (d.awards.mostPlayed || []).length) {
      html += '<h3 class="ladder-awards__title">Most challenges played</h3>' + barsHtml(d.awards.mostPlayed, function (x) { return x.played; }, function (x) { return String(x.played); });
    }
    return html ? '<section class="section card" data-help="ladder.awards"><h2>Other awards</h2>' + html + '</section>' : '';
  }

  /** The ladder's rules in words, from its settings (also on the Competitions page). */
  function rulesList(rules, comp) {
    var s = function (n) { return n === 1 ? '' : 's'; };
    var li = [];
    li.push('You can challenge any player up to ' + rules.range + ' place' + s(rules.range) + ' above you, never below.');
    li.push('A challenge must be played within ' + rules.playDays + ' day' + s(rules.playDays) + '. After that it is overdue, and a club admin awards it to either player or calls it off.');
    li.push(rules.maxOpen === 1 ? 'You can have one challenge open at a time, made or received.' : 'You can have up to ' + rules.maxOpen + ' challenges open at a time, made or received.');
    li.push(rules.move === 'swap'
      ? 'If the challenger wins, the two players swap places. If they lose, nobody moves.'
      : 'If the challenger wins, they take the beaten player\'s place and everyone in between moves down one. If they lose, nobody moves.');
    if (rules.protectDays) li.push('A player who defends their place can\'t be challenged again for ' + rules.protectDays + ' day' + s(rules.protectDays) + '.');
    if (rules.againDays) li.push('The same two players can\'t play each other again for ' + rules.againDays + ' day' + s(rules.againDays) + '.');
    li.push('The ladder moves as soon as a result is posted, before it is approved, and the move counts from the date the match was played.');
    li.push('New players join at the bottom.');
    if (comp && comp.bestOf) li.push('Matches are ' + League.bestOfText(comp.bestOf, comp.gameType).toLowerCase() + '.');
    var pz = (rules.prizes || []).map(function (p) { return p.name + ' (' + Formatters.formatDate(p.date) + ')'; });
    if (rules.mostDays) pz.push('most days at the top');
    if (rules.climber) pz.push('the biggest climber');
    if (rules.mostPlayed) pz.push('most challenges played');
    if (pz.length) li.push('Prizes: ' + pz.join(', ') + '.');
    return li;
  }

  function rulesHtml() {
    var d = state.data;
    return '<details class="section card ladder-rules" data-help="ladder.rules"><summary><h2>How this ladder works</h2></summary><ul>' +
      rulesList(d.rules, d.competition).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details>';
  }

  /* ---------- challenge ---------- */

  function shareText(res, byAdmin) {
    var d = state.data;
    var link = new URL(AppConfig.pageUrl('fixtures.html', { find: res.fixtureId }), location.href).href;
    var when = 'Best of ' + d.competition.bestOf + ', to be played by ' + day(res.playBy) + '.';
    return byAdmin
      ? res.challengerName + ' (' + ord(res.challengerPos) + ') has challenged ' + res.defenderName + ' (' + ord(res.defenderPos) + ') on the ' + d.competition.name + '. ' + when + ' Pick a time here: ' + link
      : res.challengerName + ' (' + ord(res.challengerPos) + ') has challenged you (' + ord(res.defenderPos) + ') on the ' + d.competition.name + '. ' + when + ' Pick a time here: ' + link;
  }

  function openShare(res, byAdmin) {
    var text = shareText(res, byAdmin);
    var form = AccountSession.openDialog({
      title: 'Tell ' + res.defenderName,
      body: '<p class="account-dialog__hint">The challenge is made. Alex doesn\'t send messages itself: send this the way you usually reach ' + esc(res.defenderName) + '.</p>' +
        '<div class="ft-wa" data-help="ladder.share">' + esc(text) + '</div>' +
        '<div class="btn-row">' +
        (navigator.share ? '<button type="button" class="btn btn--primary" data-share="native">Share…</button>' : '') +
        '<a class="btn ft-btn-wa" href="https://wa.me/?text=' + encodeURIComponent(text) + '" target="_blank" rel="noopener">WhatsApp</a>' +
        '<button type="button" class="btn" data-share="copy">Copy</button></div>',
      cancelLabel: 'Close',
      onClose: function () { if (state.onChanged) state.onChanged(); }
    });
    form.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-share]');
      if (!b) return;
      if (b.getAttribute('data-share') === 'native') {
        navigator.share({ text: text }).catch(function () { /* closed the share sheet */ });
        return;
      }
      var done = function () { BriefMessage.show('Copied', b, { durationMs: 1200 }); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { BriefMessage.show('Copy didn\'t work: select the text instead', b, { durationMs: 2200 }); });
      } else {
        BriefMessage.show('Select the text above to copy it', b, { durationMs: 2200 });
      }
    });
  }

  /** What happens either way, for the challenge dialog. */
  function factsHtml(challengerId, defenderId) {
    var d = state.data;
    var order = d.players.map(function (p) { return p.playerId; });
    var ci = order.indexOf(challengerId);
    var di = order.indexOf(defenderId);
    var winText = d.rules.move === 'swap'
      ? nameOf(challengerId) + ' goes ' + ord(di + 1) + ', ' + nameOf(defenderId) + ' ' + ord(ci + 1)
      : nameOf(challengerId) + ' goes ' + ord(di + 1) + (ci - di > 1 ? ', ' + ord(di + 1) + ' to ' + ord(ci) + ' down one' : ', ' + nameOf(defenderId) + ' ' + ord(ci + 1));
    var row = function (k, v) { return '<li><span>' + esc(k) + '</span><b>' + esc(v) + '</b></li>'; };
    return '<ul class="ladder-facts">' +
      row('Play by', day(Formatters.addDaysIso(d.today, d.rules.playDays))) +
      row('Best of', d.competition.bestOf + ' ' + Formatters.frameWord(d.competition.gameType, d.competition.bestOf !== 1)) +
      row('If ' + nameOf(challengerId) + ' wins', winText) +
      row('If ' + nameOf(defenderId) + ' wins', 'Nobody moves' + (d.rules.protectDays ? '; ' + nameOf(defenderId) + ' is protected for ' + d.rules.protectDays + ' day' + (d.rules.protectDays === 1 ? '' : 's') : '')) +
      '</ul>';
  }

  function send(challengerId, defenderId, byAdmin) {
    var payload = { compId: state.data.competition.compId, defenderId: defenderId };
    if (byAdmin) payload.challengerId = challengerId;
    return ApiClient.post('makeChallenge', payload).then(function (res) {
      AccountSession.closeDialog();
      openShare(res, byAdmin);
    });
  }

  function openChallenge(defenderId) {
    var me = League.myPlayerId(state.club);
    var d = state.data;
    var mine = d.players.filter(function (p) { return p.playerId === me; })[0];
    var theirs = d.players.filter(function (p) { return p.playerId === defenderId; })[0];
    if (!mine || !theirs) return;
    AccountSession.openDialog({
      title: 'Challenge ' + theirs.playerName,
      body: '<p class="ladder-vs"><span><b>' + esc(mine.playerName) + '</b><span class="muted small">' + ord(mine.position) + ' · you</span></span>' +
        '<span class="muted">v</span><span><b>' + esc(theirs.playerName) + '</b><span class="muted small">' + ord(theirs.position) + '</span></span></p>' +
        factsHtml(me, defenderId),
      submitLabel: 'Send challenge',
      onSubmit: function () { return send(me, defenderId, false); }
    });
  }

  /** Club admin: a challenge for a player who doesn't use the app. The same rules apply. */
  function openChallengeFor() {
    var d = state.data;
    var players = d.players;
    var first = players[players.length - 1].playerId;
    var opt = function (p, sel) {
      return '<option value="' + esc(p.playerId) + '"' + (p.playerId === sel ? ' selected' : '') + '>' + ord(p.position) + ' ' + esc(p.playerName) + '</option>';
    };
    var form = AccountSession.openDialog({
      title: 'Challenge for a player',
      className: 'account-dialog__card--wide',
      body: '<p class="account-dialog__hint">For players who don\'t use the app. The same rules apply as when they challenge themselves.</p>' +
        '<label class="field"><span class="field__label">Challenger</span><select class="field__input" name="challenger" data-help="ladder.forChallenger">' +
        players.slice(1).map(function (p) { return opt(p, first); }).join('') + '</select></label>' +
        '<label class="field"><span class="field__label">Challenges</span><select class="field__input" name="defender" data-help="ladder.forDefender"></select></label>' +
        '<p class="field__hint js-why"></p><div class="js-facts"></div>',
      submitLabel: 'Send challenge',
      onSubmit: function (fm) {
        var c = fm.elements.challenger.value;
        var t = fm.elements.defender.value;
        if (!t) throw new Error('Choose who to challenge.');
        return send(c, t, true);
      }
    });
    var chSel = form.elements.challenger;
    var dfSel = form.elements.defender;
    var submit = form.querySelector('.account-dialog__submit');
    var sync = function () {
      var e = eligibleFor(dfSel.value ? chSel.value : '').filter(function (x) { return x.defenderId === dfSel.value; })[0];
      var why = form.querySelector('.js-why');
      why.textContent = e && !e.ok ? reasonText(e, chSel.value, dfSel.value, false) + '.' : '';
      form.querySelector('.js-facts').innerHTML = e && e.ok ? factsHtml(chSel.value, dfSel.value) : '';
      submit.disabled = !(e && e.ok);
    };
    var fill = function () {
      var list = eligibleFor(chSel.value);
      var okFirst = list.filter(function (x) { return x.ok; })[0];
      dfSel.innerHTML = list.length
        ? list.slice().reverse().map(function (x) {
          var p = players.filter(function (q) { return q.playerId === x.defenderId; })[0];
          return opt(p, okFirst ? okFirst.defenderId : '');
        }).join('')
        : '<option value="">Nobody above in range</option>';
      sync();
    };
    chSel.addEventListener('change', fill);
    dfSel.addEventListener('change', sync);
    fill();
  }

  /* ---------- render ---------- */

  function onClick(ev) {
    var b = ev.target.closest('button[data-act]');
    if (!b || !state) return;
    var act = b.getAttribute('data-act');
    if (act === 'challenge') openChallenge(b.getAttribute('data-player'));
    else if (act === 'challenge-for') openChallengeFor();
  }

  function onChange(ev) {
    if (!state) return;
    if (ev.target.classList.contains('js-chart-player')) state.chartPlayer = ev.target.value;
    else if (ev.target.classList.contains('js-chart-compare')) state.comparePlayer = ev.target.value;
    else return;
    // Each list blocks the player chosen in the other.
    [['.js-chart-player', state.comparePlayer], ['.js-chart-compare', state.chartPlayer]].forEach(function (s) {
      Array.prototype.forEach.call(state.box.querySelector(s[0]).options, function (o) { o.disabled = !!o.value && o.value === s[1]; });
    });
    var svg = state.box.querySelector('.js-chart');
    svg.innerHTML = chartSvg();
    svg.setAttribute('aria-label', chartLabel());
  }

  function render(box, data, opts) {
    var same = state && state.box === box && state.data && state.data.competition &&
      data.competition && state.data.competition.compId === data.competition.compId;
    state = { box: box, data: data, club: opts.club, onChanged: opts.onChanged,
      chartPlayer: same ? state.chartPlayer : null, comparePlayer: same ? state.comparePlayer : '' };
    box.innerHTML = ladderHtml() + chartHtml() + prizesHtml() + daysHtml() + awardsHtml() + rulesHtml();
    if (!box.getAttribute('data-ladder-wired')) {
      box.setAttribute('data-ladder-wired', '1');
      box.addEventListener('click', onClick);
      box.addEventListener('change', onChange);
    }
  }

  return { render: render, rulesList: rulesList };
})();
