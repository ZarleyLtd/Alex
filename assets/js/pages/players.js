/**
 * players.html (club admin): the club's players, with active players counted against the
 * club's player limit. Add one or several, rename, retire or bring back, delete.
 */
var PlayersPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var players = [];

  function brief(text, anchor) {
    BriefMessage.show(text, anchor || document.body, { durationMs: 1400 });
  }

  function activeCount() {
    return players.filter(function (p) { return p.active; }).length;
  }

  function max() {
    return club.limits ? club.limits.maxPlayers : 0;
  }

  function isFull() {
    return max() > 0 && activeCount() >= max();
  }

  function renderUsage() {
    var el = document.getElementById('player-usage');
    var retired = players.length - activeCount();
    el.innerHTML = 'Active players: <strong' + (isFull() ? ' class="is-full"' : '') + '>' + esc(Formatters.limitText(activeCount(), max())) + '</strong>' +
      (retired ? ' &middot; ' + retired + ' retired' : '') +
      (isFull() ? '. The club is at its player limit: retire a player, or ask the main admin to raise it.' : '.');
  }

  function row(p) {
    var bits = [];
    if (p.compCount) bits.push(p.compCount + ' competition' + (p.compCount === 1 ? '' : 's'));
    if (p.matchCount) bits.push(p.matchCount + ' match' + (p.matchCount === 1 ? '' : 'es') + ' played');
    return '<li class="admin-row' + (p.active ? '' : ' is-retired') + '" data-player="' + esc(p.playerId) + '">' +
      '<div class="admin-row__main"><span class="admin-row__name">' + esc(p.playerName) + '</span>' +
      (p.active ? '' : ' <span class="badge badge--suspended">Retired</span>') +
      (p.claimed ? ' <span class="badge" title="Has an account">Account</span>' : '') +
      (bits.length ? '<span class="admin-row__meta">' + esc(bits.join(' · ')) + '</span>' : '') +
      '</div><div class="admin-row__actions">' +
      '<a class="btn btn--small btn--quiet" href="' + esc(AppConfig.pageUrl('player.html', { player: p.playerId })) + '" data-help="players.view">View</a>' +
      '<button type="button" class="btn btn--small" data-act="edit" data-help="players.edit">Edit</button>' +
      '</div></li>';
  }

  function render() {
    renderUsage();
    var q = document.getElementById('player-search').value.trim().toLowerCase();
    var retired = document.getElementById('show-retired').checked;
    var list = players.filter(function (p) {
      return (retired || p.active) && (!q || p.playerName.toLowerCase().indexOf(q) !== -1);
    });
    var box = document.getElementById('player-list');
    if (!players.length) {
      box.innerHTML = '<p class="muted">No players yet. Use <strong>Add player</strong>, or <strong>Add several</strong> to paste a list of names.</p>';
      return;
    }
    box.innerHTML = list.length
      ? '<ul class="admin-rows">' + list.map(row).join('') + '</ul>'
      : '<p class="muted">No players match.</p>';
  }

  function load() {
    return ApiClient.get('getPlayers').then(function (res) {
      players = res.players || [];
      render();
    }).catch(function (err) {
      document.getElementById('player-list').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
    });
  }

  function find(id) {
    return players.filter(function (p) { return p.playerId === id; })[0] || null;
  }

  /* ---------- dialogs ---------- */

  /** The connected account, when it is a member of this club not yet linked to a player. */
  function unlinkedMe() {
    var acc = AccountSession.account();
    return acc && AccountSession.membership(club.clubId) && !AccountSession.playerFor(club.clubId) ? acc : null;
  }

  function openEdit(p) {
    var isNew = !p;
    var me = isNew ? unlinkedMe() : null;
    var x = p || { playerName: '', active: true };
    var body =
      '<label class="field"><span class="field__label">Name</span><input class="field__input" name="playerName" maxlength="80" required value="' + esc(x.playerName) + '" data-help="players.name"></label>' +
      (isNew ? (isFull() ? '<p class="notice notice--warn small">The club is at its player limit, so a new player can\'t be added.</p>' : '') +
        (me ? '<label class="check"><input type="checkbox" name="isMe" data-help="players.isMe"> This is me: link this player to my account (' + esc(me.handle) + ')</label>' : '')
        : '<label class="check"><input type="checkbox" name="active"' + (x.active ? ' checked' : '') + ' data-help="players.active"> Active</label>' +
          '<p class="field__hint">A retired player keeps their results but isn\'t offered for new competitions, and doesn\'t count against the limit.</p>');
    var footer = isNew ? '' : '<button type="button" class="btn btn--small btn--quiet js-player-delete" data-help="players.delete">Delete this player</button>';
    var form = AccountSession.openDialog({
      title: isNew ? 'Add player' : 'Edit player',
      body: body,
      submitLabel: isNew ? 'Add' : 'Save',
      footer: footer,
      onSubmit: function (fm) {
        var name = fm.elements.playerName.value.trim();
        if (!name) throw new Error('Enter a name.');
        var payload = { playerName: name, active: isNew ? true : fm.elements.active.checked };
        if (!isNew) payload.playerId = x.playerId;
        var linkMe = !!(me && fm.elements.isMe && fm.elements.isMe.checked);
        return ApiClient.post('upsertPlayer', payload).then(function (res) {
          if (!linkMe) return null;
          return ApiClient.post('setMemberPlayer', { accountId: me.id, playerId: res.playerId }).then(function () {
            return AccountSession.refresh();
          });
        }).then(function () {
          AccountSession.closeDialog();
          brief(isNew ? name + ' added' + (linkMe ? ' and linked to you' : '') : 'Saved');
          return load();
        });
      }
    });
    var del = form.querySelector('.js-player-delete');
    if (del) {
      del.addEventListener('click', function () {
        ConfirmDialog.show({
          title: 'Delete ' + x.playerName + '?',
          message: 'Only a player with no matches, breaks or account can be deleted. Otherwise, retire them instead.',
          confirmLabel: 'Delete',
          danger: true
        }).then(function (yes) {
          if (!yes) return;
          WorkingIndicator.withWorking(ApiClient.post('deletePlayer', { playerId: x.playerId }), 'Deleting…')
            .then(function () {
              AccountSession.closeDialog();
              brief('Player deleted');
              return load();
            })
            .catch(function (err) { AccountSession.showDialogError(err.message); });
        });
      });
    }
  }

  function openBulk() {
    var room = max() ? Math.max(0, max() - activeCount()) : 0;
    AccountSession.openDialog({
      title: 'Add several players',
      body:
        '<label class="field"><span class="field__label">Names, one per line</span>' +
        '<textarea class="field__input" name="names" rows="10" data-help="players.bulkNames"></textarea>' +
        '<span class="field__hint">Names already in the club are skipped.' + (max() ? ' Room for ' + room + ' more.' : '') + '</span></label>',
      submitLabel: 'Add them',
      onSubmit: function (fm) {
        var names = fm.elements.names.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
        if (!names.length) throw new Error('Enter at least one name.');
        return ApiClient.post('bulkAddPlayers', { names: names }).then(function (res) {
          AccountSession.closeDialog();
          var added = (res.added || []).length;
          var skipped = (res.skipped || []).length;
          brief(added + ' added' + (skipped ? ', ' + skipped + ' already there' : ''));
          return load();
        });
      }
    });
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      return AccountSession.gatePage({ role: 'clubAdmin', content: '#page-content' }).then(function (ok) {
        if (!ok) return;
        document.getElementById('player-new').addEventListener('click', function () { openEdit(null); });
        document.getElementById('player-bulk').addEventListener('click', openBulk);
        document.getElementById('player-search').addEventListener('input', render);
        document.getElementById('show-retired').addEventListener('change', render);
        document.getElementById('player-list').addEventListener('click', function (ev) {
          var btn = ev.target.closest('button[data-act="edit"]');
          if (!btn) return;
          var p = find(btn.closest('[data-player]').getAttribute('data-player'));
          if (p) openEdit(p);
        });
        return load();
      });
    });
  }

  return { init: init };
})();
