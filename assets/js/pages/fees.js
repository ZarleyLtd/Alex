/**
 * fees.html (club admin): who has paid each competition's entry fee, and how.
 * One row per entrant. The Paid tick records a payment with the competition's fee and today's
 * date; Details opens a dialog for the amount, date, method, who paid and a note. A player who
 * has left the competition keeps their row while a payment or note is recorded for them.
 */
var FeesPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  // Labels for the stored codes; a competition's own methods are stored and shown as typed.
  var METHODS = { cash: 'Cash', bank_transfer: 'Bank transfer', card: 'Card', online: 'Online', other: 'Other' };

  /** How (feedback-2026-12-19 item 7): Cash, the competition's methods A to Z, the entry's own if it is neither, then Other. */
  function methodOptions(selected) {
    var list = (data.competition.paymentMethods || []).slice().sort(function (a, b) { return a.localeCompare(b, undefined, { sensitivity: 'base' }); });
    var values = ['cash'].concat(list);
    if (selected && selected !== 'other' && values.indexOf(selected) === -1) values.push(selected);
    values.push('other');
    return values.map(function (v) {
      return '<option value="' + esc(v) + '"' + (v === selected ? ' selected' : '') + '>' + esc(METHODS[v] || v) + '</option>';
    }).join('');
  }
  var club = null;
  var comps = [];
  var players = [];
  var data = null;  // the last listEntryFees answer

  function money(n) { return Formatters.money(n, data ? data.currency : club.currency); }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function paidText(f) {
    if (!f.paid) return 'Not paid' + (f.note ? ' · ' + f.note : '');
    var bits = ['Paid' + (f.amount != null ? ' ' + money(f.amount) : '')];
    if (f.paidOn) bits.push(Formatters.formatDate(f.paidOn));
    if (f.method) bits.push(METHODS[f.method] || f.method);
    var by = f.paidByPlayerName || f.paidByName;
    if (by) bits.push('paid by ' + by);
    if (f.note) bits.push(f.note);
    return bits.join(' · ');
  }

  function renderTotals() {
    var t = data.totals;
    var box = document.getElementById('fees-totals');
    var parts = [t.paid + ' of ' + t.entrants + ' paid'];
    if (t.expected != null) parts.push(money(t.collected) + ' of ' + money(t.expected));
    else parts.push(money(t.collected) + ' collected');
    box.innerHTML = '<strong>' + esc(parts[0]) + '</strong> · ' + esc(parts[1]) +
      (data.competition.entryFee == null
        ? ' <span class="muted small">(no entry fee set: add one on Competitions)</span>'
        : ' <span class="muted small">(fee ' + esc(money(data.competition.entryFee)) + ')</span>');
  }

  function render() {
    var box = document.getElementById('fees-body');
    renderTotals();
    var unpaidOnly = document.getElementById('fees-unpaid').checked;
    var list = data.fees.filter(function (f) { return !unpaidOnly || (!f.paid && f.entrant); });
    if (!data.fees.length) {
      box.innerHTML = '<p class="muted">No players in this competition yet. Add them on Competitions.</p>';
      return;
    }
    if (!list.length) {
      box.innerHTML = '<p class="muted">Everyone has paid.</p>';
      return;
    }
    box.innerHTML = '<ul class="admin-rows fees">' + list.map(function (f) {
      return '<li class="admin-row fees__row' + (f.paid ? ' is-paid' : '') + '" data-player="' + esc(f.playerId) + '">' +
        '<label class="fees__tick" data-help="fees.paid"><input type="checkbox" class="js-paid"' + (f.paid ? ' checked' : '') + '>' +
        '<span class="visually-hidden">Paid</span></label>' +
        '<div class="admin-row__main"><span class="admin-row__name">' + esc(f.playerName) +
        (f.entrant ? '' : ' <span class="badge">Left</span>') + '</span>' +
        '<span class="admin-row__meta">' + esc(paidText(f)) + '</span></div>' +
        '<div class="admin-row__actions"><button type="button" class="btn btn--small" data-act="details" data-help="fees.details">Details</button></div></li>';
    }).join('') + '</ul>';
  }

  function find(playerId) {
    return data.fees.filter(function (f) { return f.playerId === playerId; })[0];
  }

  function save(payload) {
    payload.compId = data.competition.compId;
    return ApiClient.post('saveEntryFee', payload).then(function () { return load(); });
  }

  function quickPaid(input) {
    var f = find(input.closest('[data-player]').getAttribute('data-player'));
    if (!f) return;
    if (input.checked) {
      WorkingIndicator.withWorking(save({ playerId: f.playerId, paid: true }), 'Saving…')
        .then(function () { BriefMessage.show('Paid', document.getElementById('fees-totals')); })
        .catch(function (err) { input.checked = false; BriefMessage.show(err.message, input, { durationMs: 2600 }); });
      return;
    }
    input.checked = true;
    ConfirmDialog.show({
      title: 'Mark ' + f.playerName + ' as not paid?',
      message: 'This clears the payment recorded for them (' + paidText(f) + ').',
      confirmLabel: 'Not paid',
      danger: true
    }).then(function (yes) {
      if (!yes) return;
      WorkingIndicator.withWorking(save({ playerId: f.playerId, paid: false, note: f.note }), 'Saving…')
        .catch(function (err) { BriefMessage.show(err.message, input, { durationMs: 2600 }); });
    });
  }

  function options(map, selected) {
    return Object.keys(map).map(function (k) {
      return '<option value="' + esc(k) + '"' + (k === selected ? ' selected' : '') + '>' + esc(map[k]) + '</option>';
    }).join('');
  }

  function openDetails(f) {
    var fee = data.competition.entryFee;
    var whoSel = f.paidByPlayerId ? f.paidByPlayerId : (f.paidByName ? 'other' : '');
    var who = { '': f.playerName + ' (the player)' };
    players.filter(function (p) { return p.playerId !== f.playerId && (p.active || p.playerId === f.paidByPlayerId); })
      .forEach(function (p) { who[p.playerId] = p.playerName; });
    who.other = 'Someone else…';
    var body =
      '<label class="check"><input type="checkbox" name="paid"' + (f.paid ? ' checked' : '') + ' data-help="fees.paid"> Paid</label>' +
      '<div class="js-paid-fields">' +
      '<div class="field-row">' +
      '<label class="field"><span class="field__label">Amount (' + esc(data.currency) + ')</span><input class="field__input" name="amount" inputmode="decimal" maxlength="10" value="' +
        esc(f.paid && f.amount != null ? Formatters.amount(f.amount) : (fee != null ? Formatters.amount(fee) : '')) + '" data-help="fees.amount"></label>' +
      '<label class="field"><span class="field__label">Date paid</span><input class="field__input" type="date" name="paidOn" value="' + esc(f.paidOn || today()) + '" data-help="fees.paidOn"></label>' +
      '<label class="field"><span class="field__label">How</span><select class="field__input" name="method" data-help="fees.method"><option value="">Not said</option>' + methodOptions(f.method) + '</select></label>' +
      '</div>' +
      '<label class="field"><span class="field__label">Paid by</span><select class="field__input" name="paidBy" data-help="fees.paidBy">' + options(who, whoSel) + '</select></label>' +
      '<label class="field js-paid-name"><span class="field__label">Name of who paid</span><input class="field__input" name="paidByName" maxlength="80" value="' + esc(f.paidByName) + '" data-help="fees.paidBy"></label>' +
      '</div>' +
      '<label class="field"><span class="field__label">Note</span><input class="field__input" name="note" maxlength="300" value="' + esc(f.note) + '" data-help="fees.note"></label>' +
      (f.recordedBy ? '<p class="muted small">Last recorded by ' + esc(f.recordedBy) + '.</p>' : '');
    var form = AccountSession.openDialog({
      title: f.playerName + ': ' + data.competition.name,
      body: body,
      submitLabel: 'Save',
      onSubmit: function (fm) {
        var el = fm.elements;
        var amount = el.amount.value.trim().replace(',', '.');
        if (el.paid.checked && amount && !/^\d{1,7}(\.\d{1,2})?$/.test(amount)) throw new Error('The amount is a number such as 10 or 7.50.');
        var by = el.paidBy.value;
        if (el.paid.checked && by === 'other' && !el.paidByName.value.trim()) throw new Error('Give the name of who paid.');
        return save({
          playerId: f.playerId,
          paid: el.paid.checked,
          amount: amount,
          paidOn: el.paidOn.value,
          method: el.method.value,
          paidByPlayerId: by && by !== 'other' ? by : '',
          paidByName: by === 'other' ? el.paidByName.value.trim() : '',
          note: el.note.value.trim()
        }).then(function () {
          AccountSession.closeDialog();
          BriefMessage.show('Saved', document.getElementById('fees-totals'));
        });
      }
    });
    var sync = function () {
      form.querySelector('.js-paid-fields').hidden = !form.elements.paid.checked;
      form.querySelector('.js-paid-name').hidden = form.elements.paidBy.value !== 'other';
    };
    form.elements.paid.addEventListener('change', sync);
    form.elements.paidBy.addEventListener('change', sync);
    sync();
  }

  function onClick(ev) {
    var btn = ev.target.closest('button[data-act="details"]');
    if (!btn) return;
    var f = find(btn.closest('[data-player]').getAttribute('data-player'));
    if (f) openDetails(f);
  }

  function load() {
    var compId = document.getElementById('comp-select').value;
    var box = document.getElementById('fees-body');
    if (!compId) {
      box.innerHTML = '<p class="muted">No competitions yet. Add one on Competitions.</p>';
      document.getElementById('fees-totals').textContent = '';
      return Promise.resolve();
    }
    League.setCompInQuery(compId);
    return ApiClient.post('listEntryFees', { compId: compId }).then(function (res) {
      data = res;
      render();
    }).catch(function (err) {
      box.innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
    });
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      return AccountSession.gatePage({ role: 'clubAdmin', content: '#page-content' }).then(function (ok) {
        if (!ok) return;
        return Promise.all([ApiClient.get('getCompetitions'), ApiClient.get('getPlayers')]).then(function (res) {
          comps = res[0].competitions || [];
          players = res[1].players || [];
          var select = document.getElementById('comp-select');
          League.fillCompSelect(select, comps);
          select.addEventListener('change', load);
          document.getElementById('fees-unpaid').addEventListener('change', function () { if (data) render(); });
          var body = document.getElementById('fees-body');
          body.addEventListener('click', onClick);
          body.addEventListener('change', function (ev) {
            if (ev.target.classList.contains('js-paid')) quickPaid(ev.target);
          });
          return load();
        });
      });
    });
  }

  return { init: init };
})();
