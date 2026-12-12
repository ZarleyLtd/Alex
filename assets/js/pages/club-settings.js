/**
 * club-settings.html (club admin): what a club admin may change about the club: short name,
 * venue, contact, default game, notes, rules, and whether players post their own results and
 * for how long they can change them, whether players can arrange match times (Find a time) and the
 * club's opening hours for it, and the smallest break Top Breaks lists. When the rules
 * change, the old ones can be kept as Previous rules. Name, limits, picture and status stay with
 * the main admin.
 */
var ClubSettingsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];   // Monday first
  var hours = null;                        // opening hours being edited: { "0": { open, from, to }, ... }

  function defaultHours() {
    var h = {};
    for (var d = 0; d < 7; d++) h[d] = { open: true, from: 12, to: 23 };
    return h;
  }

  function pad(h) { return (h < 10 ? '0' : '') + h + ':00'; }

  function renderHours() {
    var opts = function (sel, lo, hi) {
      var out = '';
      for (var h = lo; h <= hi; h++) out += '<option value="' + h + '"' + (h === sel ? ' selected' : '') + '>' + pad(h) + '</option>';
      return out;
    };
    document.getElementById('opening-hours').innerHTML = DAY_ORDER.map(function (d) {
      var o = hours[d];
      var bar = '';
      for (var h = 8; h < 24; h++) bar += '<i class="' + (o.open && h >= o.from && h < o.to ? 'is-on' : '') + '"></i>';
      return '<tr data-day="' + d + '"><th scope="row">' + DAY_NAMES[d] + '</th><td>' +
        '<select class="field__input" data-f="from" aria-label="' + DAY_NAMES[d] + ' opens"' + (o.open ? '' : ' disabled') + '>' + opts(o.from, 0, 23) + '</select>' +
        ' <span aria-hidden="true">–</span> ' +
        '<select class="field__input" data-f="to" aria-label="' + DAY_NAMES[d] + ' closes"' + (o.open ? '' : ' disabled') + '>' + opts(o.to, 1, 24) + '</select>' +
        '<div class="opening-hours__bar" aria-hidden="true">' + bar + '</div></td>' +
        '<td><label class="check"><input type="checkbox" data-f="closed"' + (o.open ? '' : ' checked') + '> Closed</label></td></tr>';
    }).join('');
  }

  function changeHours(ev) {
    var tr = ev.target.closest('tr[data-day]');
    if (!tr) return;
    var o = hours[tr.getAttribute('data-day')];
    var f = ev.target.getAttribute('data-f');
    if (f === 'closed') o.open = !ev.target.checked;
    if (f === 'from') { o.from = Number(ev.target.value); if (o.to <= o.from) o.to = o.from + 1; }
    if (f === 'to') { o.to = Number(ev.target.value); if (o.from >= o.to) o.from = o.to - 1; }
    renderHours();
  }

  function syncFindTime() {
    var on = document.getElementById('settings-form').elements.findTime.checked;
    document.getElementById('opening-wrap').hidden = !on;
  }

  function fill() {
    var f = document.getElementById('settings-form');
    var el = f.elements;
    document.getElementById('settings-name').textContent = club.name;
    el.shortName.value = club.shortName || '';
    el.venue.value = club.venue || '';
    el.contact.value = club.contact || '';
    el.defaultGame.innerHTML = Object.keys(Formatters.GAME_LABELS).map(function (k) {
      return '<option value="' + k + '"' + (k === club.defaultGame ? ' selected' : '') + '>' + esc(Formatters.GAME_LABELS[k]) + '</option>';
    }).join('');
    el.notes.value = club.notes || '';
    el.rules.value = club.rules || '';
    el.keepPreviousRules.checked = false;
    el.currency.value = club.currency || '€';
    var prevLine = document.getElementById('previous-rules-line');
    prevLine.querySelector('.js-previous-text').textContent = club.previousRules
      ? 'Previous rules are kept' + (club.previousRulesUntil ? ' (until ' + Formatters.formatDate(club.previousRulesUntil) + ')' : '') + '.'
      : '';
    prevLine.hidden = !club.previousRules;
    syncKeep();
    el.playerResults.checked = !!club.playerResults;
    el.resultWindowHours.value = club.resultWindowHours;
    syncWindow();
    hours = JSON.parse(JSON.stringify(club.openingHours || defaultHours()));
    el.findTime.checked = !!club.openingHours;
    renderHours();
    syncFindTime();
  }

  /** "Keep the current rules as Previous rules": only once the saved rules have been changed. */
  function syncKeep() {
    var el = document.getElementById('settings-form').elements;
    var changed = !!(club.rules || '').trim() && el.rules.value !== (club.rules || '');
    document.getElementById('keep-previous-wrap').hidden = !changed;
    if (!changed) el.keepPreviousRules.checked = false;
  }

  function send(data, btn) {
    btn.disabled = true;
    return WorkingIndicator.withWorking(ApiClient.post('updateClubSettings', data), 'Saving…').then(function (res) {
      club = res.club;
      AppConfig.setClub(club);
      SiteNav.setClub(club);
      fill();
      BriefMessage.show('Saved', btn, { durationMs: 1200 });
    }).catch(function (err) {
      BriefMessage.show(err.message, btn, { durationMs: 2600 });
    }).then(function () { btn.disabled = false; });
  }

  /** Every setting as saved now (for a save that changes only one thing). */
  function current() {
    return {
      shortName: club.shortName, venue: club.venue, contact: club.contact, defaultGame: club.defaultGame,
      notes: club.notes, rules: club.rules, playerResults: club.playerResults,
      resultWindowHours: club.resultWindowHours, currency: club.currency || '€'
    };
  }

  function removePrevious(ev) {
    var btn = ev.currentTarget;
    ConfirmDialog.show({
      title: 'Remove previous rules?',
      message: 'The Rules page stops linking to them. This can\'t be undone.',
      confirmLabel: 'Remove',
      danger: true
    }).then(function (yes) {
      if (yes) send(Object.assign(current(), { removePreviousRules: true }), btn);
    });
  }

  function syncWindow() {
    var el = document.getElementById('settings-form').elements;
    document.getElementById('window-wrap').hidden = !el.playerResults.checked;
  }

  function save(ev) {
    ev.preventDefault();
    var f = ev.target;
    var el = f.elements;
    var btn = f.querySelector('button[type="submit"]');
    var windowHours = Number(el.resultWindowHours.value);
    if (!Number.isInteger(windowHours) || windowHours < 0 || windowHours > 720) {
      BriefMessage.show('Hours are a whole number from 0 to 720.', btn, { durationMs: 2200 });
      return;
    }
    var currency = el.currency.value.trim();
    if (!currency) {
      BriefMessage.show('Give a currency symbol, for example €.', btn, { durationMs: 2200 });
      return;
    }
    send({
      shortName: el.shortName.value.trim(),
      venue: el.venue.value.trim(),
      contact: el.contact.value.trim(),
      defaultGame: el.defaultGame.value,
      notes: el.notes.value,
      rules: el.rules.value,
      keepPreviousRules: el.keepPreviousRules.checked,
      playerResults: el.playerResults.checked,
      resultWindowHours: windowHours,
      currency: currency,
      openingHours: el.findTime.checked ? hours : null
    }, btn);
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      return AccountSession.gatePage({ role: 'clubAdmin', content: '#page-content' }).then(function (ok) {
        if (!ok) return;
        // Fresh copy, not the cached one, so the form shows what is saved now.
        return ApiClient.get('getClub').then(function (res) { club = res.club; }).catch(function () {}).then(function () {
          fill();
          var f = document.getElementById('settings-form');
          f.addEventListener('submit', save);
          f.elements.playerResults.addEventListener('change', syncWindow);
          f.elements.findTime.addEventListener('change', syncFindTime);
          document.getElementById('opening-hours').addEventListener('change', changeHours);
          f.elements.rules.addEventListener('input', syncKeep);
          document.getElementById('previous-rules-remove').addEventListener('click', removePrevious);
          if (AccountSession.isAdmin()) document.getElementById('settings-main-admin').hidden = false;
        });
      });
    });
  }

  return { init: init };
})();
