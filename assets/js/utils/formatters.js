/**
 * Small display helpers shared by pages.
 */
var Formatters = (function () {
  'use strict';

  var GAME_LABELS = {
    snooker: 'Snooker',
    'pool-8': '8-ball pool',
    'pool-9': '9-ball pool',
    'pool-10': '10-ball pool'
  };

  var COMP_TYPE_LABELS = {
    league: 'League',
    knockout: 'Knockout',
    'double-eliminator': 'Double elimination',
    ladder: 'Ladder'
  };

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function gameLabel(gameType) {
    return GAME_LABELS[gameType] || gameType || '';
  }

  function compTypeLabel(type) {
    return COMP_TYPE_LABELS[type] || type || '';
  }

  /** Snooker counts frames; pool games count racks. */
  function isPool(gameType) {
    return !!gameType && gameType !== 'snooker';
  }

  function frameWord(gameType, plural) {
    var w = isPool(gameType) ? 'rack' : 'frame';
    return plural ? w + 's' : w;
  }

  /** "3 of 5", or "3 (no limit)" when max is 0. */
  function limitText(used, max) {
    return max ? used + ' of ' + max : used + ' (no limit)';
  }

  /** Plain text to paragraphs, escaped. Blank lines split paragraphs; single newlines become <br>. */
  function paragraphs(text) {
    var t = String(text || '').trim();
    if (!t) return '';
    return t.split(/\n\s*\n/).map(function (p) {
      return '<p>' + escapeHtml(p).replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  /**
   * Rules text split into sections: a line starting "## " begins one, titled by the rest of the
   * line. Returns { intro, sections: [{ title, body }] } with intro and bodies as raw text
   * (sections is empty when there is no "## " line).
   */
  function ruleSections(text) {
    var out = { intro: '', sections: [] };
    var current = null;
    var intro = [];
    String(text || '').replace(/\r\n/g, '\n').split('\n').forEach(function (line) {
      var m = /^##\s+(.*\S)\s*$/.exec(line);
      if (m) {
        current = { title: m[1], lines: [] };
        out.sections.push(current);
      } else if (current) {
        current.lines.push(line);
      } else {
        intro.push(line);
      }
    });
    out.intro = intro.join('\n').trim();
    out.sections = out.sections.map(function (s) { return { title: s.title, body: s.lines.join('\n').trim() }; });
    return out;
  }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /** Day, month index and year of a date ("YYYY-MM-DD" is taken as written; a timestamp in local time). */
  function dateParts(iso) {
    var m = /^(d{4})-(d{2})-(d{2})$/.exec(String(iso));
    if (m) return { day: Number(m[3]), month: Number(m[2]) - 1, year: Number(m[1]), d: null };
    var d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    return { day: d.getDate(), month: d.getMonth(), year: d.getFullYear(), d: d };
  }

  /** "7 Dec 2026", the same on every device whatever its language settings. */
  function formatDate(iso) {
    if (!iso) return '';
    var p = dateParts(iso);
    return p ? p.day + ' ' + MONTHS[p.month] + ' ' + p.year : String(iso);
  }

  /** "7 Dec" (no year). */
  function formatDayMonth(iso) {
    if (!iso) return '';
    var p = dateParts(iso);
    return p ? p.day + ' ' + MONTHS[p.month] : '';
  }

  /** "7 Dec 2026, 14:05" (24-hour clock). */
  /** 10 → "10", 7.5 → "7.50" (whole amounts without cents). */
  function amount(n) {
    var v = Number(n);
    if (!isFinite(v)) return '';
    return v % 1 === 0 ? String(v) : v.toFixed(2);
  }

  /** An amount with the club's currency symbol: "€10", "£7.50". */
  function money(n, currency) {
    return n == null || n === '' ? '' : (currency || '€') + amount(n);
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    var p = dateParts(iso);
    if (!p) return '';
    if (!p.d) return formatDate(iso);
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return formatDate(iso) + ', ' + two(p.d.getHours()) + ':' + two(p.d.getMinutes());
  }

  /** A match's date with its time when it has one: "Thu 17 Dec 2026, 19:00" style (formatDate plus the time). */
  function matchWhen(date, time) {
    if (!date) return '';
    return formatDate(date) + (time ? ', ' + time : '');
  }

  /** <option>s for a match time on the hour: none, then 00:00 to 23:00. */
  function hourOptions(selected) {
    var out = '<option value="">No time</option>';
    for (var h = 0; h < 24; h++) {
      var v = (h < 10 ? '0' : '') + h + ':00';
      out += '<option value="' + v + '"' + (v === selected ? ' selected' : '') + '>' + v + '</option>';
    }
    return out;
  }

  /** Today's date as "YYYY-MM-DD" in local time (for date inputs). */
  function todayIso() {
    var d = new Date();
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }

  /** 1 → "1st", 2 → "2nd", 11 → "11th", 23 → "23rd". */
  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'];
    var v = Math.abs(Number(n)) % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  /** "YYYY-MM-DD" moved by n days (calendar days, no time zone shift). */
  function addDaysIso(iso, n) {
    var d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  /** Whole days from one "YYYY-MM-DD" to another. */
  function daysBetweenIso(from, to) {
    return Math.round((Date.parse(String(to).slice(0, 10) + 'T00:00:00Z') - Date.parse(String(from).slice(0, 10) + 'T00:00:00Z')) / 86400000);
  }

  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /** "Tue 19 Jan" for a "YYYY-MM-DD" (no year). */
  function weekdayDate(iso) {
    if (!iso) return '';
    var d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z');
    if (isNaN(d.getTime())) return String(iso);
    return WEEKDAYS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()];
  }

  return {
    GAME_LABELS: GAME_LABELS,
    ordinal: ordinal,
    addDaysIso: addDaysIso,
    daysBetweenIso: daysBetweenIso,
    weekdayDate: weekdayDate,
    escapeHtml: escapeHtml,
    gameLabel: gameLabel,
    compTypeLabel: compTypeLabel,
    isPool: isPool,
    frameWord: frameWord,
    limitText: limitText,
    paragraphs: paragraphs,
    formatDate: formatDate,
    amount: amount,
    money: money,
    formatDayMonth: formatDayMonth,
    matchWhen: matchWhen,
    hourOptions: hourOptions,
    formatDateTime: formatDateTime,
    ruleSections: ruleSections,
    todayIso: todayIso
  };
})();
