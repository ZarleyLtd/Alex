/**
 * handicaps.html: handicaps per game type. Pick a game, then see each player's current handicap
 * for it (the latest one already in effect) and the full history, with the change, the reason and
 * who set it. Club admins add, change and delete. Competitions with "use handicaps" show the
 * handicap for their own game beside the players' names. The chosen game is kept in ?game=.
 */
var HandicapsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var data = { handicaps: [], latest: [] };
  var players = null;
  var game = '';

  function isAdmin() {
    return AccountSession.isClubAdmin(club.clubId);
  }

  function signed(n) {
    return n > 0 ? '+' + n : String(n);
  }

  /** Game types, the club's default first. */
  function gameOrder() {
    var all = Object.keys(Formatters.GAME_LABELS);
    var first = club.defaultGame && all.indexOf(club.defaultGame) !== -1 ? club.defaultGame : all[0];
    return [first].concat(all.filter(function (g) { return g !== first; }));
  }

  function gameOptions(selected) {
    return gameOrder().map(function (g) {
      return '<option value="' + esc(g) + '"' + (g === selected ? ' selected' : '') + '>' + esc(Formatters.gameLabel(g)) + '</option>';
    }).join('');
  }

  /** The handicap this one replaced: the same player and game, the next one back in the history. */
  function previousOf(h) {
    var list = data.handicaps;
    for (var i = list.indexOf(h) + 1; i < list.length; i++) {
      if (list[i].playerId === h.playerId && list[i].gameType === h.gameType) return list[i];
    }
    return null;
  }

  function render() {
    var me = League.myPlayerId(club);
    var cur = data.latest.filter(function (h) { return h.active && h.gameType === game; });
    var history = data.handicaps.filter(function (h) { return h.gameType === game; });
    var admin = isAdmin();
    var today = Formatters.todayIso();
    var label = Formatters.gameLabel(game);
    var box = document.getElementById('handicaps-body');
    var html = cur.length
      ? '<section class="card standings"><div class="table-scroll"><table class="st"><thead><tr>' +
        '<th class="st__name" scope="col">Player</th><th scope="col" class="st__pts">Handicap</th><th scope="col">Since</th></tr></thead><tbody>' +
        cur.map(function (h) {
          return '<tr' + (h.playerId === me ? ' class="is-me"' : '') + '><th class="st__name" scope="row">' + League.playerLink(h.playerId, h.playerName) + '</th>' +
            '<td class="st__pts">' + esc(signed(h.handicap)) + '</td><td>' + esc(Formatters.formatDate(h.effectiveDate)) + '</td></tr>';
        }).join('') + '</tbody></table></div></section>'
      : '<p class="muted">No ' + esc(label) + ' handicaps set.</p>';

    if (history.length) {
      html += '<section class="section card"><div class="manage__head"><h2>History</h2></div>' +
        '<p class="muted small">Every ' + esc(label) + ' handicap set, newest first. A handicap counts from its date; one dated in the future waits until then.</p>' +
        '<ul class="admin-rows hc-history" data-help="handicaps.history">' + history.map(function (h) {
          var prev = previousOf(h);
          var meta = 'From ' + Formatters.formatDate(h.effectiveDate) + (h.effectiveDate > today ? ' (not yet)' : '') +
            (h.setBy ? ' · set by ' + h.setBy : '');
          return '<li class="admin-row" data-handicap="' + esc(h.handicapId) + '"><div class="admin-row__main">' +
            '<span class="admin-row__name">' + esc(h.playerName) + ' ' +
            (prev ? '<span class="hc-history__was">' + esc(signed(prev.handicap)) + ' &rarr;</span> ' : '') + esc(signed(h.handicap)) + '</span>' +
            '<span class="admin-row__meta">' + esc(meta) + '</span>' +
            (h.reason ? '<span class="hc-history__reason">' + esc(h.reason) + '</span>' : '') + '</div>' +
            (admin ? '<div class="admin-row__actions"><button type="button" class="btn btn--small" data-act="edit" data-help="handicaps.edit">Edit</button></div>' : '') +
            '</li>';
        }).join('') + '</ul></section>';
    }
    box.innerHTML = html;
    document.getElementById('handicap-add').hidden = !admin;
  }

  function setGame(g) {
    game = g;
    var sel = document.getElementById('game-filter');
    if (sel.value !== g) sel.value = g;
    var url = new URL(window.location.href);
    url.searchParams.set('game', g);
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    render();
  }

  function load() {
    return ApiClient.get('getHandicaps').then(function (res) {
      data = { handicaps: res.handicaps || [], latest: res.latest || [] };
      render();
    }).catch(function (err) {
      document.getElementById('handicaps-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
    });
  }

  function loadPlayers() {
    if (players) return Promise.resolve(players);
    return ApiClient.get('getPlayers').then(function (res) {
      players = (res.players || []).filter(function (p) { return p.active; });
      return players;
    });
  }

  function openEdit(h) {
    loadPlayers().then(function (list) {
      var isNew = !h;
      var x = h || { playerId: '', gameType: game, handicap: 0, effectiveDate: Formatters.todayIso(), reason: '' };
      var form = AccountSession.openDialog({
        title: isNew ? 'Set a handicap' : 'Edit handicap',
        body:
          '<label class="field"><span class="field__label">Player</span><select class="field__input" name="playerId" data-help="handicaps.player">' +
          '<option value="">Choose…</option>' + list.map(function (p) {
            return '<option value="' + esc(p.playerId) + '"' + (p.playerId === x.playerId ? ' selected' : '') + '>' + esc(p.playerName) + '</option>';
          }).join('') + '</select></label>' +
          '<label class="field"><span class="field__label">Game</span><select class="field__input" name="gameType" data-help="handicaps.fGame">' +
          gameOptions(x.gameType) + '</select></label>' +
          '<div class="field-row">' +
          '<label class="field"><span class="field__label">Handicap</span><input class="field__input" name="handicap" type="number" step="1" min="-200" max="200" value="' + esc(x.handicap) + '" data-help="handicaps.value">' +
          '<span class="field__hint">Points start, e.g. 14 or -7.</span></label>' +
          '<label class="field"><span class="field__label">From</span><input class="field__input" name="effectiveDate" type="date" value="' + esc(x.effectiveDate) + '" data-help="handicaps.date"></label>' +
          '</div>' +
          '<label class="field"><span class="field__label">Reason <span class="muted">(optional)</span></span>' +
          '<textarea class="field__input hc-reason" name="reason" maxlength="300" rows="2" placeholder="e.g. Won the autumn league" data-help="handicaps.reason">' + esc(x.reason || '') + '</textarea></label>',
        submitLabel: 'Save',
        footer: isNew ? '' : '<button type="button" class="btn btn--small btn--quiet js-handicap-delete" data-help="handicaps.delete">Delete this handicap</button>',
        onSubmit: function (fm) {
          var el = fm.elements;
          if (!el.playerId.value) throw new Error('Choose a player.');
          var value = Number(el.handicap.value);
          if (!Number.isInteger(value) || value < -200 || value > 200) throw new Error('A handicap is a whole number from -200 to 200.');
          if (!el.effectiveDate.value) throw new Error('Choose the date it counts from.');
          var payload = {
            playerId: el.playerId.value, gameType: el.gameType.value, handicap: value,
            effectiveDate: el.effectiveDate.value, reason: el.reason.value.trim()
          };
          if (!isNew) payload.handicapId = x.handicapId;
          return ApiClient.post('upsertHandicap', payload).then(function () {
            AccountSession.closeDialog();
            BriefMessage.show('Saved', document.body, { durationMs: 1200 });
            if (payload.gameType !== game) setGame(payload.gameType);
            return load();
          });
        }
      });
      var del = form.querySelector('.js-handicap-delete');
      if (del) {
        del.addEventListener('click', function () {
          ConfirmDialog.show({ title: 'Delete this handicap?', confirmLabel: 'Delete', danger: true }).then(function (yes) {
            if (!yes) return;
            WorkingIndicator.withWorking(ApiClient.post('deleteHandicap', { handicapId: x.handicapId }), 'Deleting…')
              .then(function () { AccountSession.closeDialog(); return load(); })
              .catch(function (err) { AccountSession.showDialogError(err.message); });
          });
        });
      }
    }).catch(function (err) { BriefMessage.show(err.message, document.body, { durationMs: 2400 }); });
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      var order = gameOrder();
      var asked = new URLSearchParams(window.location.search).get('game');
      game = order.indexOf(asked) !== -1 ? asked : order[0];
      var sel = document.getElementById('game-filter');
      sel.innerHTML = gameOptions(game);
      sel.addEventListener('change', function () { setGame(sel.value); });
      document.getElementById('handicap-add').addEventListener('click', function () { openEdit(null); });
      document.getElementById('handicaps-body').addEventListener('click', function (ev) {
        var btn = ev.target.closest('button[data-act="edit"]');
        if (!btn) return;
        var id = btn.closest('[data-handicap]').getAttribute('data-handicap');
        var h = data.handicaps.filter(function (x) { return x.handicapId === id; })[0];
        if (h) openEdit(h);
      });
      window.addEventListener(AccountSession.EVENT_NAME, render);
      return AccountSession.ready().then(load);
    });
  }

  return { init: init };
})();
