/**
 * club-settings.html (club admin): what a club admin may change about the club: short name,
 * venue, contact, default game, notes, rules, and whether players post their own results and
 * for how long they can change them, and the smallest break Top Breaks lists. When the rules
 * change, the old ones can be kept as Previous rules. Name, limits, picture and status stay with
 * the main admin.
 */
var ClubSettingsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;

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
    el.minTopBreak.value = club.minTopBreak || 0;
    var prevLine = document.getElementById('previous-rules-line');
    prevLine.querySelector('.js-previous-text').textContent = club.previousRules
      ? 'Previous rules are kept' + (club.previousRulesUntil ? ' (until ' + Formatters.formatDate(club.previousRulesUntil) + ')' : '') + '.'
      : '';
    prevLine.hidden = !club.previousRules;
    syncKeep();
    el.playerResults.checked = !!club.playerResults;
    el.resultWindowHours.value = club.resultWindowHours;
    syncWindow();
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
      resultWindowHours: club.resultWindowHours, minTopBreak: club.minTopBreak || 0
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
    var hours = Number(el.resultWindowHours.value);
    if (!Number.isInteger(hours) || hours < 0 || hours > 720) {
      BriefMessage.show('Hours are a whole number from 0 to 720.', btn, { durationMs: 2200 });
      return;
    }
    var minBreak = Number(el.minTopBreak.value || 0);
    if (!Number.isInteger(minBreak) || minBreak < 0 || minBreak > 147) {
      BriefMessage.show('The smallest break is a whole number from 0 to 147.', btn, { durationMs: 2200 });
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
      resultWindowHours: hours,
      minTopBreak: minBreak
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
          f.elements.rules.addEventListener('input', syncKeep);
          document.getElementById('previous-rules-remove').addEventListener('click', removePrevious);
          if (AccountSession.isAdmin()) document.getElementById('settings-main-admin').hidden = false;
        });
      });
    });
  }

  return { init: init };
})();
