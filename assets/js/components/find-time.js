/**
 * FindTime: the two players of a match arrange when to play it (feedback-2026-12-12 item 5;
 * design in prototypes/scheduler.html). Opened from the result dialog ("Find a time") or from a
 * shared link (fixtures.html?find=<fixtureId>).
 * FindTime.open({ club, fixtureId, onChanged })
 *
 * One player offers hours (free or maybe) in the next 14 days when the club is open. The other
 * ticks from that list only: one tick agrees the time (it becomes the match's date and time),
 * several (fewer than offered) go back, and so on until someone ticks a single time. Instead of
 * ticking, the player whose turn it is can suggest other times. Each turn ends with a share
 * sheet (the phone's share menu, WhatsApp or Copy link). Signed in only; club admins and
 * approvers who aren't playing see it without taking a turn.
 * Server: getSchedule, offerTimes, narrowTimes, agreeTime (docs/API.md).
 */
var FindTime = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ---------- small helpers ---------- */

  function addDays(day, n) {
    var d = new Date(day + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function dayParts(day) { var d = new Date(day + 'T12:00:00Z'); return { dow: d.getUTCDay(), date: d.getUTCDate(), month: d.getUTCMonth() }; }
  function dayName(day) { var p = dayParts(day); return DOW[p.dow] + ' ' + p.date + ' ' + MON[p.month]; }
  function pad(h) { return (h < 10 ? '0' : '') + h + ':00'; }
  function keyOf(s) { return s.d + '|' + s.h; }
  function slotText(k) { var p = k.split('|'); return dayName(p[0]) + ', ' + pad(Number(p[1])); }
  function times(n) { return n + ' time' + (n === 1 ? '' : 's'); }
  function size(o) { return Object.keys(o).length; }

  /* ---------- add to calendar ---------- */

  /** 'ios', 'android' or '' (anything else). iPads that call themselves a Mac count as iOS. */
  function device() {
    var ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    return '';
  }

  /** The calendar file from the server: Apple's "Add to Calendar" sheet on iPhone, any calendar app elsewhere. */
  function calendarFileUrl(fixtureId) {
    return AppConfig.apiUrl + '?action=matchCalendar&club=' + encodeURIComponent(AppConfig.getClubId()) + '&fixture=' + encodeURIComponent(fixtureId);
  }

  /** Google Calendar's "new event" page, filled in (opens the Calendar app on Android). Times are Irish time. */
  function googleCalendarUrl(ev) {
    var p = ev.date.split('-').map(Number);
    var t = ev.time.split(':').map(Number);
    var start = Date.UTC(p[0], p[1] - 1, p[2], t[0], t[1] || 0);
    var stamp = function (ms) { return new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15); };
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
      '&text=' + encodeURIComponent(ev.title) +
      '&dates=' + stamp(start) + '/' + stamp(start + ev.minutes * 60000) +
      '&ctz=Europe/Dublin' +
      '&location=' + encodeURIComponent(ev.location) +
      '&details=' + encodeURIComponent(ev.details);
  }

  /** One "Add to calendar" button chosen for the phone, and "Other calendar" for when the guess is wrong. */
  function calendarHtml(st) {
    var ev = st.calendar;
    if (!ev) return '';
    var file = '<a class="btn" href="' + esc(calendarFileUrl(st.fixture.fixtureId)) + '" data-help="findTime.calendar">';
    var google = '<a class="btn" href="' + esc(googleCalendarUrl(ev)) + '" target="_blank" rel="noopener" data-help="findTime.calendar">';
    var android = device() === 'android';
    return '<div class="ft-cal">' +
      (android ? google : file) + '<span aria-hidden="true">📅</span> Add to calendar</a>' +
      '<button type="button" class="btn btn--small btn--quiet" data-ft="other-cal" data-help="findTime.otherCalendar">Other calendar</button>' +
      '<div class="ft-cal__other" hidden>' +
      (android ? file + 'Calendar file (Samsung, Outlook…)</a>' : google + 'Google Calendar</a>') +
      '</div></div>';
  }

  function matchName(st) {
    var f = st.fixture;
    var round = /^\d+$/.test(f.roundLabel) ? 'Week ' + f.roundLabel
      : League.matchTitle({ roundLabel: f.roundLabel, roundName: f.roundName, stage: 'knockout' }, f.compType);
    return f.compName + (round ? ' (' + round + ')' : '');
  }

  function nameOf(st, pid) { return pid === st.fixture.playerAId ? st.fixture.playerAName : st.fixture.playerBName; }
  function otherOf(st, pid) { return pid === st.fixture.playerAId ? st.fixture.playerBId : st.fixture.playerAId; }
  function turns(st) { return st.schedule ? st.schedule.turns : []; }
  function lastTurn(st) { var t = turns(st); return t[t.length - 1] || null; }

  function shareLink(st) {
    return new URL(AppConfig.pageUrl('fixtures.html', { find: st.fixture.fixtureId }), location.href).href;
  }

  /* ---------- the grid ---------- */

  /** Days in the window, and hour columns from the earliest opening to the latest closing. */
  function frame(st) {
    var days = [];
    for (var i = 0; i < st.window.days; i++) days.push(addDays(st.window.today, i));
    var lo = 24, hi = 0;
    days.forEach(function (d) {
      var o = st.openingHours[String(dayParts(d).dow)];
      if (o && o.open) { lo = Math.min(lo, o.from); hi = Math.max(hi, o.to); }
    });
    var cols = [];
    for (var h = lo; h < hi; h++) cols.push(h);
    return { days: days, cols: cols };
  }

  function bookable(st, day, h) {
    var o = st.openingHours[String(dayParts(day).dow)];
    if (!o || !o.open || h < o.from || h >= o.to) return false;
    return !(day === st.window.today && h <= st.window.hourNow);
  }

  /** A sent time that can still be played: in today's window, open, and not already past. */
  function stillAhead(st, s) {
    return s.d >= st.window.today && s.d <= addDays(st.window.today, st.window.days - 1) && bookable(st, s.d, s.h);
  }
  function aheadOf(st, slots) { return (slots || []).filter(function (s) { return stillAhead(st, s); }); }

  /**
   * cell(day, h) -> { cls, button, label } for each open hour. Closed and past hours are striped.
   */
  function gridHtml(st, cell, drag) {
    var fr = frame(st);
    if (!fr.cols.length) return '<p class="muted">The club has no opening hours in the next ' + st.window.days + ' days.</p>';
    var html = '<div class="ft-grid-wrap' + (drag ? ' is-drag' : '') + '"><div class="ft-grid" style="grid-template-columns: 4.4rem repeat(' + fr.cols.length + ', var(--ft-cell-w))">';
    html += '<div class="ft-grid__corner" aria-hidden="true"></div>';
    fr.cols.forEach(function (h) { html += '<div class="ft-grid__col" data-help="findTime.hours">' + h + '</div>'; });
    fr.days.forEach(function (d) {
      var p = dayParts(d);
      html += '<div class="ft-grid__day' + (p.dow === 0 || p.dow === 6 ? ' is-weekend' : '') + '"><b>' + DOW[p.dow] + '</b>' + p.date + ' ' + MON[p.month] + '</div>';
      fr.cols.forEach(function (h) {
        if (!bookable(st, d, h)) { html += '<div class="ft-cell is-closed" title="' + esc(dayName(d) + ' ' + pad(h)) + ': closed"></div>'; return; }
        var c = cell(d, h);
        var title = esc(dayName(d) + ' ' + pad(h));
        html += c.button
          ? '<button type="button" class="ft-cell ' + c.cls + '" data-k="' + d + '|' + h + '" title="' + title + '" aria-label="' + esc(dayName(d) + ', ' + pad(h) + (c.label ? ': ' + c.label : '')) + '"' + (c.pressed !== undefined ? ' aria-pressed="' + c.pressed + '"' : '') + '></button>'
          : '<div class="ft-cell ' + c.cls + '" data-k="' + d + '|' + h + '"' + (c.why ? ' data-why="' + c.why + '"' : '') + ' title="' + title + '" aria-hidden="true"></div>';
      });
    });
    return html + '</div></div>';
  }

  function legend(items) {
    return '<div class="ft-legend">' + items.map(function (x) { return '<span><i class="ft-sw ' + x[0] + '"></i>' + esc(x[1]) + '</span>'; }).join('') + '</div>';
  }

  /** extra: my last turn while it is still changeable (off st on screen). */
  function roundsHtml(st, now, extra) {
    var t = turns(st).concat(extra ? [extra] : []);
    if (!t.length) return '';
    var parts = t.map(function (x, i) {
      var who = nameOf(st, x.playerId);
      var text = x.kind === 'offer' ? who + (i ? ' suggested ' : ' offered ') + x.slots.length : who + ' kept ' + x.slots.length;
      return '<span>' + esc(text) + '</span>';
    });
    var s = st.schedule;
    if (s.status === 'agreed') parts.push('<span class="is-done">' + esc(nameOf(st, s.agreedBy) + ' agreed ' + slotText(s.agreedDate + '|' + s.agreedHour).replace(/^\w+ /, '')) + '</span>');
    else if (s.status === 'cancelled') parts.push('<span>Stopped</span>');
    else if (now) parts.push('<span class="is-now">' + esc(now) + '</span>');
    return '<div class="ft-rounds">' + parts.join('<b aria-hidden="true">›</b>') + '</div>';
  }

  /* ---------- the dialog ---------- */

  function open(opts) {
    if (!AccountSession.isSignedIn()) {
      // Signed in only: connect first, then carry on.
      var once = function () {
        window.removeEventListener(AccountSession.EVENT_NAME, once);
        if (AccountSession.isSignedIn()) open(opts);
      };
      window.addEventListener(AccountSession.EVENT_NAME, once);
      AccountSession.openConnect();
      BriefMessage.show('Connect to arrange your match time', document.querySelector('.account-dialog__title') || document.body, { durationMs: 2400 });
      return;
    }
    var st = null;          // state from the server
    var mode = '';          // offer | suggest | choose | agreed | view | share
    var paint = {};         // offer/suggest: "d|h" -> free | maybe
    var ticked = {};        // choose: "d|h" -> free | maybe
    var shareText = '';
    var changed = false;
    var replacing = false;  // my turn was the last one and the other player hasn't answered: still mine to change
    var mine = null;        // that turn (taken off st on screen while it can be changed)

    var form = AccountSession.openDialog({
      title: 'Find a time',
      className: 'account-dialog__card--wide ft-dialog',
      body: '<p class="muted">Loading&hellip;</p>',
      submitLabel: 'OK',
      submitKind: 'go',
      cancelLabel: 'Close',
      onSubmit: function () { return primary(); },
      onClose: function () {
        window.removeEventListener('pointerup', endPaint);
        window.removeEventListener('pointercancel', endPaint);
        if (changed && opts.onChanged) opts.onChanged();
      }
    });
    var body = form.querySelector('.account-dialog__body');
    var submit = form.querySelector('.account-dialog__submit');

    /** Gold when the button sends or agrees times (it changes data), green when it only shares (feedback-2026-12-19 item 9). */
    function setPrimary(label, enabled) {
      submit.hidden = !label;
      submit.textContent = label || 'OK';
      submit.disabled = !enabled;
      var saves = /^(Send|Agree|Pick)/.test(label || '');
      submit.classList.toggle('btn--save', saves);
      submit.classList.toggle('btn--primary', !saves);
    }

    function load() {
      return ApiClient.post('getSchedule', { fixtureId: opts.fixtureId }).then(function (res) {
        st = res;
        pickMode();
        render();
      }).catch(function (err) {
        body.innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
        setPrimary('', false);
      });
    }

    function pickMode() {
      var s = st.schedule;
      paint = {};
      ticked = {};
      replacing = false;
      mine = null;
      if (!st.me) mode = 'view';
      else if (st.fixture.hasResult) mode = 'view';
      else if (!s || s.status === 'cancelled') mode = 'offer';
      else if (s.status === 'agreed') mode = 'agreed';
      else if (st.turnPlayerId === st.me) mode = 'choose';
      else editMine();
    }

    function header(sub) {
      var f = st.fixture;
      form.querySelector('.account-dialog__title').textContent = 'Find a time: ' + f.playerAName + ' v ' + f.playerBName;
      return '<p class="account-dialog__hint">' + esc(matchName(st)) + (sub ? ' · ' + esc(sub) : '') + '</p>';
    }

    function render() {
      if (mode === 'offer' || mode === 'suggest') renderPaint();
      else if (mode === 'choose') renderChoose();
      else if (mode === 'agreed') renderAgreed();
      else if (mode === 'share') renderShare();
      else renderView();
      showLatest();
    }

    /**
     * The grid opens scrolled right, with the latest hours in view; dragging the hour numbers
     * scrolls it sideways (feedback-2026-12-19 item 2). Dragging along a day still paints.
     */
    function showLatest() {
      var wrap = body.querySelector('.ft-grid-wrap');
      if (!wrap) return;
      wrap.scrollLeft = wrap.scrollWidth;
      wireHourDrag(wrap);
    }

    function wireHourDrag(wrap) {
      var drag = null;
      wrap.addEventListener('pointerdown', function (ev) {
        if (!ev.target.closest('.ft-grid__col, .ft-grid__corner')) return;
        ev.preventDefault();
        drag = { id: ev.pointerId, x: ev.clientX, left: wrap.scrollLeft };
        try { wrap.setPointerCapture(ev.pointerId); } catch (e) { /* not capturable */ }
        wrap.classList.add('is-scrolling');
      });
      wrap.addEventListener('pointermove', function (ev) {
        if (!drag || ev.pointerId !== drag.id) return;
        wrap.scrollLeft = drag.left - (ev.clientX - drag.x);
      });
      var stop = function (ev) {
        if (!drag || ev.pointerId !== drag.id) return;
        drag = null;
        wrap.classList.remove('is-scrolling');
      };
      wrap.addEventListener('pointerup', stop);
      wrap.addEventListener('pointercancel', stop);
    }

    /* ----- offer / suggest ----- */

    function renderPaint() {
      var theirs = {};
      if (mode === 'suggest' && lastTurn(st)) lastTurn(st).slots.forEach(function (s) { theirs[keyOf(s)] = true; });
      body.innerHTML = header(replacing ? 'waiting for ' + nameOf(st, otherOf(st, st.me)) : 'next ' + st.window.days + ' days') +
        roundsHtml(st, replacing ? nameOf(st, otherOf(st, st.me)) + ' chooses' : mode === 'suggest' ? nameOf(st, st.me) + ' suggests other times' : '', replacing && mine) +
        sentHint() +
        '<div class="ft-hint" data-help="findTime.grid"' + (replacing ? ' hidden' : '') + '>Tap an hour once for <b>free</b>, again for <b>maybe</b>, a third time to clear. Drag along a day to fill several hours. Striped hours are when the club is closed (or already past).</div>' +
        legend([['ft-sw--free', 'Free'], ['ft-sw--maybe', 'Maybe'], ['', 'Can\'t'], ['ft-sw--closed', 'Closed']].concat(mode === 'suggest' ? [['ft-sw--theirs', nameOf(st, lastTurn(st).playerId) + '\'s times']] : [])) +
        gridHtml(st, function (d, h) {
          var k = d + '|' + h;
          var s = paint[k];
          return { button: true, cls: (s ? 'is-' + s : '') + (theirs[k] ? ' is-theirs' : ''), label: s || 'not set' };
        }, true) +
        (mode === 'suggest' ? '<p class="ft-links"><button type="button" class="btn btn--small btn--quiet" data-ft="back-choose">Back to ' + esc(nameOf(st, lastTurn(st).playerId)) + '\'s times</button></p>' : '');
      countPaint();
      wirePaint();
    }

    function countPaint() {
      var f = 0, m = 0;
      Object.keys(paint).forEach(function (k) { if (paint[k] === 'free') f++; else m++; });
      if (unchanged()) setPrimary('Share again', true);
      else setPrimary(f + m ? 'Send ' + times(f + m) + ' to ' + nameOf(st, otherOf(st, st.me)) : 'Pick some times', f + m > 0);
      var hint = body.querySelector('.ft-count');
      if (hint) hint.textContent = f + ' free · ' + m + ' maybe';
    }

    function nextState(s) { return s === 'free' ? 'maybe' : s === 'maybe' ? null : 'free'; }
    function setCell(el, s) {
      var k = el.getAttribute('data-k');
      if (s) paint[k] = s; else delete paint[k];
      el.classList.toggle('is-free', s === 'free');
      el.classList.toggle('is-maybe', s === 'maybe');
    }

    var painting = null;
    function wirePaint() {
      var grid = body.querySelector('.ft-grid');
      if (!grid) return;
      grid.addEventListener('pointerdown', function (ev) {
        var el = ev.target.closest('button.ft-cell');
        if (!el) return;
        ev.preventDefault();
        painting = { state: nextState(paint[el.getAttribute('data-k')]), seen: {} };
        painting.seen[el.getAttribute('data-k')] = true;
        setCell(el, painting.state);
        countPaint();
      });
      grid.addEventListener('pointermove', function (ev) {
        if (!painting) return;
        var el = document.elementFromPoint(ev.clientX, ev.clientY);
        el = el && el.closest && el.closest('.ft-grid button.ft-cell');
        if (!el || painting.seen[el.getAttribute('data-k')]) return;
        painting.seen[el.getAttribute('data-k')] = true;
        setCell(el, painting.state);
        countPaint();
      });
      grid.addEventListener('keydown', function (ev) {
        var el = ev.target.closest('button.ft-cell');
        if (!el || (ev.key !== 'Enter' && ev.key !== ' ')) return;
        ev.preventDefault();
        setCell(el, nextState(paint[el.getAttribute('data-k')]));
        countPaint();
      });
    }
    var endPaint = function () { painting = null; };
    window.addEventListener('pointerup', endPaint);
    window.addEventListener('pointercancel', endPaint);

    /* ----- choose ----- */

    function renderChoose() {
      var t = lastTurn(st);
      var from = t.playerId;
      var offered = {};
      t.slots.forEach(function (s) { offered[keyOf(s)] = s.s; });
      // Ruled out: hours in the turns since the last fresh list that the latest one dropped.
      var earlier = {};
      var all = turns(st);
      for (var i = all.length - 2; i >= 0; i--) {
        all[i].slots.forEach(function (s) { if (!offered[keyOf(s)]) earlier[keyOf(s)] = true; });
        if (all[i].kind === 'offer') break;
      }
      var n = t.slots.length;
      var only = t.kind === 'offer'
        ? 'Only the ' + times(n) + ' ' + nameOf(st, from) + ' offered can be ticked.'
        : 'Only the ' + times(n) + ' ' + nameOf(st, from) + ' kept can be ticked; crossed-out times were ruled out earlier.';
      body.innerHTML = header(replacing ? 'waiting for ' + nameOf(st, from) : t.kind === 'offer' ? nameOf(st, from) + '\'s times' : nameOf(st, from) + ' can make ' + times(n)) +
        roundsHtml(st, replacing ? nameOf(st, from) + ' chooses' : nameOf(st, st.me) + ' chooses', replacing && mine) +
        sentHint() +
        '<div class="ft-hint" data-help="findTime.choose"' + (replacing ? ' hidden' : '') + '>' + (n > 1
          ? 'Tick <b>one</b> time to agree it, or <b>several</b> (fewer than ' + n + ') to send them back to ' + esc(nameOf(st, from)) + ' to narrow down.'
          : 'Tick the time to agree it.') +
        '<br>' + esc(only) + ' To bring back another time, use <b>Suggest other times</b>.</div>' +
        legend((replacing ? [['ft-sw--free ft-sw--dim', nameOf(st, from) + '\'s times you didn\'t keep'], ['ft-sw--pick', 'Kept']]
          : [['ft-sw--free', nameOf(st, from) + ' free'], ['ft-sw--maybe', nameOf(st, from) + ' maybe'], ['ft-sw--pick', 'Your tick']])
          .concat(size(earlier) ? [['ft-sw--dropped', 'Ruled out']] : []).concat([['ft-sw--closed', 'Closed']])) +
        gridHtml(st, function (d, h) {
          var k = d + '|' + h;
          if (offered[k]) return { button: true, cls: 'is-' + offered[k] + (ticked[k] ? ' is-pick' : replacing ? ' is-dim' : ''), label: nameOf(st, from) + ' ' + offered[k], pressed: !!ticked[k] };
          return earlier[k] ? { cls: 'is-dropped', why: 'dropped' } : { cls: 'is-unoffered', why: 'unoffered' };
        }, false) +
        '<p class="ft-links"><span class="ft-choice muted small"></span><button type="button" class="btn btn--small btn--quiet" data-ft="suggest" data-help="findTime.suggest">None of these work: Suggest other times</button></p>';
      showChoice();
      body.querySelector('.ft-grid') && body.querySelector('.ft-grid').addEventListener('click', function (ev) {
        var why = ev.target.closest('[data-why]');
        if (why) {
          BriefMessage.show(why.getAttribute('data-why') === 'dropped'
            ? 'Ruled out earlier. Use Suggest other times to bring it back.'
            : 'Not offered. Use Suggest other times to offer it.', why, { durationMs: 2200 });
          return;
        }
        var el = ev.target.closest('button.ft-cell');
        if (!el) return;
        var k = el.getAttribute('data-k');
        if (ticked[k]) delete ticked[k]; else ticked[k] = offered[k];
        el.classList.toggle('is-pick', !!ticked[k]);
        el.classList.toggle('is-dim', replacing && !ticked[k]);
        el.setAttribute('aria-pressed', String(!!ticked[k]));
        showChoice();
      });
    }

    function showChoice() {
      var t = lastTurn(st);
      var n = size(ticked);
      var total = t.slots.length;
      var line = body.querySelector('.ft-choice');
      var from = nameOf(st, t.playerId);
      if (unchanged()) { setPrimary('Share again', true); line.textContent = 'Tap a time to change what you kept.'; return; }
      if (!n) { setPrimary('Agree', false); line.textContent = 'Tick the times that suit you.'; return; }
      if (n === 1) {
        var k = Object.keys(ticked)[0];
        setPrimary('Agree ' + slotText(k), true);
        line.textContent = ticked[k] === 'maybe' ? from + ' marked this one maybe.' : '';
        return;
      }
      if (n >= total) { setPrimary('Send back', false); line.textContent = 'Untick at least one to narrow it down.'; return; }
      setPrimary('Send ' + n + ' to ' + from, true);
      line.textContent = n + ' of ' + total + ' ticked.';
    }

    /* ----- my last turn, until the other player answers ----- */

    function keysOf(slots) { return slots.map(function (x) { return keyOf(x) + '=' + x.s; }).sort().join(','); }

    /**
     * Takes my last turn off (on screen only) and shows it again, filled in and still changeable.
     * Only the times still ahead come back: past ones are striped and can't be cleared, so they
     * mustn't be sent again (feedback-2026-12-16 item 1).
     */
    function editMine() {
      mine = turns(st).pop();
      replacing = true;
      st.turnPlayerId = st.me;
      if (mine.kind === 'narrow') {
        mode = 'choose';
        aheadOf(st, mine.slots).forEach(function (x) { ticked[keyOf(x)] = x.s; });
      } else {
        mode = turns(st).length ? 'suggest' : 'offer';
        aheadOf(st, mine.slots).forEach(function (x) { paint[keyOf(x)] = x.s; });
      }
    }

    /** Still what I sent (less any times that have passed): the button shares it again instead of sending. */
    function unchanged() {
      if (!replacing) return false;
      var now = mode === 'choose' ? ticked : paint;
      if (mine.kind === 'narrow' ? mode !== 'choose' : mode === 'choose') return false;
      return keysOf(Object.keys(now).map(function (k) { var p = k.split('|'); return { d: p[0], h: Number(p[1]), s: now[k] }; })) === keysOf(aheadOf(st, mine.slots));
    }

    function sentHint() {
      if (!replacing) return '';
      var other = nameOf(st, otherOf(st, st.me));
      var gone = mine.slots.length - aheadOf(st, mine.slots).length;
      return '<div class="ft-hint" data-help="findTime.change">You sent ' + esc(other) + ' ' + times(mine.slots.length) +
        (gone ? ' (' + gone + ' of them ' + (gone === 1 ? 'has' : 'have') + ' passed since)' : '') + '. Until ' + esc(other) +
        ' answers you can still change them: tap the times, then send again.</div>';
    }

    /** The turn number the server has: one more than shown while changing my last turn. */
    function turnNo() { return turns(st).length + (replacing ? 1 : 0); }

    /* ----- waiting, agreed, view ----- */

    function readOnlyGrid(slots, cls) {
      var map = {};
      (slots || []).forEach(function (s) { map[keyOf(s)] = s.s; });
      return gridHtml(st, function (d, h) {
        var k = d + '|' + h;
        return map[k] ? { cls: cls ? cls : 'is-' + map[k] } : { cls: 'is-unoffered' };
      }, false);
    }

    function renderAgreed() {
      var s = st.schedule;
      var k = s.agreedDate + '|' + s.agreedHour;
      body.innerHTML = header('agreed') + roundsHtml(st, '') +
        '<p class="ft-agreed"><span class="ft-agreed__chip">✓ ' + esc(slotText(k)) + '</span></p>' +
        '<p class="muted small">This is now the match\'s date and time, on Fixtures and the players\' pages.</p>' +
        calendarHtml(st) +
        '<p class="ft-links"><button type="button" class="btn btn--small btn--quiet" data-ft="restart">Start again</button></p>';
      shareText = agreedText(k);
      setPrimary('Share', true);
    }

    function renderView() {
      var s = st.schedule;
      var t = lastTurn(st);
      var line = st.fixture.hasResult ? 'This match has a result.'
        : !s || s.status === 'cancelled' ? 'The players haven\'t started arranging a time.'
        : s.status === 'agreed' ? 'Agreed: ' + slotText(s.agreedDate + '|' + s.agreedHour) + '.'
        : 'It\'s ' + nameOf(st, st.turnPlayerId) + '\'s turn to choose.';
      body.innerHTML = header('') + (s ? roundsHtml(st, s.status === 'open' ? nameOf(st, st.turnPlayerId) + ' chooses' : '') : '') +
        '<p>' + esc(line) + '</p>' +
        (s && s.status === 'open' && t ? legend([['ft-sw--free', 'Free'], ['ft-sw--maybe', 'Maybe']]) + readOnlyGrid(t.slots) : '');
      setPrimary('', false);
    }

    /* ----- share ----- */

    function turnText(t) {
      var who = nameOf(st, t.playerId);
      var link = shareLink(st);
      var n = aheadOf(st, t.slots).length;   // "Share again" later on: only the times still ahead
      if (t.kind === 'narrow') return who + ' can make ' + n + ' of your times for our ' + matchName(st) + ' match. Tick one to agree it, or several to narrow it down: ' + link;
      if (turns(st).length > 1) return who + ' can\'t make those times for our ' + matchName(st) + ' match, but suggests ' + times(n) + '. Tick the ones that suit you: ' + link;
      return who + ' wants to arrange our ' + matchName(st) + ' match and has offered ' + times(n) + '. Tick the ones that suit you: ' + link;
    }

    function agreedText(k) {
      var f = st.fixture;
      return 'Agreed: ' + f.playerAName + ' v ' + f.playerBName + ' (' + matchName(st) + ') on ' + slotText(k).replace(', ', ' at ') + '. ' + shareLink(st);
    }

    function renderShare() {
      var other = nameOf(st, otherOf(st, st.me));
      body.innerHTML = header('tell ' + other) + roundsHtml(st, '') +
        '<p>Send this to ' + esc(other) + ':</p>' +
        '<div class="ft-wa" data-help="findTime.share">' + esc(shareText) + '</div>' +
        '<div class="btn-row">' +
        (navigator.share ? '<button type="button" class="btn btn--primary" data-ft="native-share">Share…</button>' : '') +
        '<a class="btn ft-btn-wa" href="https://wa.me/?text=' + encodeURIComponent(shareText) + '" target="_blank" rel="noopener">WhatsApp</a>' +
        '<button type="button" class="btn" data-ft="copy">Copy</button></div>';
      // Close is the only button (feedback-2026-12-19 item 1): opening Find a time again shows the sent times to change.
      setPrimary('', false);
    }

    function share(text) {
      shareText = text;
      mode = 'share';
      render();
    }

    /* ----- actions ----- */

    function after(res) {
      st = res;
      changed = true;
      replacing = false;
    }

    /** The other phone moved first (or the turn changed): show why, then the latest times. */
    function primary() {
      return act().catch(function (err) {
        if (err && (err.code === 'STALE_TURN' || err.code === 'NOT_YOUR_TURN')) {
          return load().then(function () { throw err; });
        }
        throw err;
      });
    }

    function act() {
      if (unchanged()) {
        turns(st).push(mine);   // as sent: share it again
        st.turnPlayerId = otherOf(st, st.me);
        share(turnText(mine));
        return Promise.resolve();
      }
      if (mode === 'offer' || mode === 'suggest') {
        var slots = Object.keys(paint).map(function (k) { var p = k.split('|'); return { d: p[0], h: Number(p[1]), s: paint[k] }; });
        return ApiClient.post('offerTimes', { fixtureId: st.fixture.fixtureId, slots: slots, turnNo: turnNo(), replace: replacing }).then(function (res) {
          after(res);
          share(turnText(lastTurn(st)));
        });
      }
      if (mode === 'choose') {
        var keys = Object.keys(ticked);
        if (keys.length === 1) {
          return ApiClient.post('agreeTime', { fixtureId: st.fixture.fixtureId, slot: keys[0], turnNo: turnNo(), replace: replacing }).then(function (res) {
            after(res);
            share(agreedText(keys[0]));
          });
        }
        return ApiClient.post('narrowTimes', { fixtureId: st.fixture.fixtureId, keep: keys, turnNo: turnNo(), replace: replacing }).then(function (res) {
          after(res);
          share(turnText(lastTurn(st)));
        });
      }
      if (mode === 'agreed') { share(shareText); return Promise.resolve(); }
      return Promise.resolve();
    }

    body.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ft]');
      if (!b) return;
      var what = b.getAttribute('data-ft');
      if (what === 'suggest') { mode = 'suggest'; paint = {}; render(); }
      else if (what === 'back-choose') {
        mode = 'choose'; ticked = {};
        if (replacing && mine.kind === 'narrow') aheadOf(st, mine.slots).forEach(function (x) { ticked[keyOf(x)] = x.s; });
        render();
      }
      else if (what === 'restart') { mode = 'offer'; paint = {}; render(); }
      else if (what === 'other-cal') { b.hidden = true; body.querySelector('.ft-cal__other').hidden = false; }
      else if (what === 'copy') {
        var done = function () { BriefMessage.show('Copied', b, { durationMs: 1200 }); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(shareText).then(done, function () { BriefMessage.show('Copy didn\'t work: select the text instead', b, { durationMs: 2200 }); });
        else BriefMessage.show('Select the text above to copy it', b, { durationMs: 2200 });
      } else if (what === 'native-share') {
        navigator.share({ text: shareText }).catch(function () { /* closed the share sheet */ });
      }
    });

    load();
  }

  return { open: open };
})();
