/**
 * club-accounts.html (club admin): who has an account in the club and with what role, invite
 * codes for players (one per player) and for approvers or club admins, password reset codes,
 * linking a member (yourself included) to a player, and removing an account from the club.
 */
var ClubAccountsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var data = { players: [], members: [], invites: [] };

  var ROLES = { player: 'Player', approver: 'Approver', admin: 'Club admin' };

  function brief(text, anchor) {
    BriefMessage.show(text, anchor || document.body, { durationMs: 1400 });
  }

  function fail(err, anchor) {
    BriefMessage.show(err.message || String(err), anchor || document.body, { durationMs: 2600 });
  }

  function when(iso) {
    return Formatters.formatDate(iso);
  }

  function clubLink() {
    return new URL(AppConfig.pageUrl('index.html'), window.location.href).href;
  }

  function myAccountId() {
    var acc = AccountSession.account && AccountSession.account();
    return acc ? String(acc.id) : '';
  }

  /* ---------- render ---------- */

  function roleSelect(m) {
    return '<select class="field__input js-role" data-help="accounts.role" aria-label="Role for ' + esc(m.handle) + '">' +
      Object.keys(ROLES).map(function (k) {
        return '<option value="' + k + '"' + (k === m.role ? ' selected' : '') + (k === 'player' && !m.playerId ? ' disabled' : '') + '>' + ROLES[k] + '</option>';
      }).join('') + '</select>';
  }

  /** "Plays as": not a player, or one of the active players nobody else is linked to. */
  function playerSelect(m) {
    var free = data.players.filter(function (p) {
      return p.playerId === m.playerId || (p.active && !p.account);
    });
    return '<select class="field__input js-player" data-help="accounts.playsAs" aria-label="' + esc(m.handle) + ' plays as">' +
      '<option value="">Not a player</option>' + free.map(function (p) {
        return '<option value="' + esc(p.playerId) + '"' + (p.playerId === m.playerId ? ' selected' : '') + '>Plays as ' + esc(p.playerName) + '</option>';
      }).join('') + '</select>';
  }

  function membersHtml() {
    if (!data.members.length) return '<p class="muted">No accounts yet. Make an invite code for a player below.</p>';
    var me = myAccountId();
    var mine = memberById(me);
    var note = mine && !mine.playerId
      ? '<p class="notice small" data-help="accounts.linkMe">You aren\'t linked to a player in this club. If you play, choose yourself under <strong>Plays as</strong> on your row, or add yourself on <a href="' + esc(AppConfig.pageUrl('players.html')) + '">Players</a> and tick <strong>This is me</strong>.</p>'
      : '';
    return note + '<ul class="admin-rows">' + data.members.map(function (m) {
      var bits = [];
      if (m.lastSeenAt) bits.push('last seen ' + when(m.lastSeenAt));
      return '<li class="admin-row" data-account="' + esc(m.id) + '"><div class="admin-row__main">' +
        '<span class="admin-row__name">' + esc(m.handle) + '</span>' +
        (m.id === me ? ' <span class="badge">You</span>' : '') +
        (m.isAdmin ? ' <span class="badge badge--brass">Main admin</span>' : '') +
        (m.disabled ? ' <span class="badge badge--suspended">Disabled</span>' : '') +
        '<span class="admin-row__meta">' + esc(bits.join(' · ')) + '</span></div>' +
        '<div class="admin-row__actions">' + playerSelect(m) + roleSelect(m) +
        '<button type="button" class="btn btn--small" data-act="reset" data-help="accounts.reset">Reset code</button>' +
        (m.id === me ? '' : '<button type="button" class="btn btn--small btn--quiet" data-act="remove" data-help="accounts.remove">Remove</button>') +
        '</div></li>';
    }).join('') + '</ul>';
  }

  function inviteFor(playerId) {
    return data.invites.filter(function (i) { return i.purpose === 'invite' && i.playerId === playerId; })[0] || null;
  }

  function playersHtml() {
    var list = data.players.filter(function (p) { return p.active && !p.account; });
    if (!list.length) return '<p class="muted">Every active player has an account.</p>';
    return '<ul class="admin-rows">' + list.map(function (p) {
      var inv = inviteFor(p.playerId);
      return '<li class="admin-row" data-player="' + esc(p.playerId) + '"><div class="admin-row__main">' +
        '<span class="admin-row__name">' + esc(p.playerName) + '</span>' +
        (inv ? '<span class="admin-row__meta">Code made, unused until ' + esc(when(inv.expiresAt)) + '</span>' : '') +
        '</div><div class="admin-row__actions">' +
        '<button type="button" class="btn btn--small' + (inv ? '' : ' btn--primary') + '" data-act="invite-player" data-help="accounts.invitePlayer">' + (inv ? 'New code' : 'Invite') + '</button>' +
        '</div></li>';
    }).join('') + '</ul>';
  }

  function invitesHtml() {
    if (!data.invites.length) return '<p class="muted">No unused codes.</p>';
    return '<ul class="admin-rows">' + data.invites.map(function (i) {
      var what = i.purpose === 'reset'
        ? 'Password reset for ' + (i.handle || 'an account')
        : (ROLES[i.role] || 'Player') + ' invite' + (i.playerName ? ' for ' + i.playerName : '');
      return '<li class="admin-row" data-invite="' + esc(i.id) + '"><div class="admin-row__main">' +
        '<span class="admin-row__name">' + esc(what) + '</span>' +
        '<span class="admin-row__meta">' + (i.label ? esc(i.label) + ' · ' : '') + 'until ' + esc(when(i.expiresAt)) + '</span></div>' +
        '<div class="admin-row__actions"><button type="button" class="btn btn--small btn--quiet" data-act="revoke" data-help="accounts.revoke">Cancel code</button></div></li>';
    }).join('') + '</ul>';
  }

  function render() {
    document.getElementById('members-list').innerHTML = membersHtml();
    document.getElementById('players-list').innerHTML = playersHtml();
    document.getElementById('invites-list').innerHTML = invitesHtml();
  }

  function load() {
    return ApiClient.post('listClubAccounts', {}).then(function (res) {
      data = { players: res.players || [], members: res.members || [], invites: res.invites || [] };
      render();
    }).catch(function (err) {
      document.getElementById('members-list').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
    });
  }

  /* ---------- codes ---------- */

  /** An invite: the link carries the code; Share sends the link, the code and what to do. */
  function showInvite(title, intro, res, what) {
    var link = CodeDialog.inviteLink(clubLink(), res.code);
    CodeDialog.show({
      title: title, intro: intro, code: res.code, expiresAt: res.expiresAt, link: link,
      message: CodeDialog.inviteMessage({ what: what, link: link, code: res.code, expiresAt: res.expiresAt })
    });
  }

  function invitePlayer(p, btn) {
    btn.disabled = true;
    WorkingIndicator.withWorking(ApiClient.post('issueInvite', { clubId: club.clubId, role: 'player', playerId: p.playerId, label: 'Invite for ' + p.playerName }), 'Making a code…')
      .then(function (res) {
        showInvite('Invite for ' + p.playerName,
          'Tap <strong>Share invite</strong> to send ' + esc(p.playerName) + ' the link and the code in one message. The link opens Register with the code filled in, and their account is linked to them as a player.',
          res, 'join ' + club.name + ' as the player ' + p.playerName);
        return load();
      })
      .catch(function (err) { fail(err, btn); })
      .then(function () { btn.disabled = false; });
  }

  function openHelperInvite() {
    var unlinked = data.players.filter(function (p) { return p.active && !p.account; });
    AccountSession.openDialog({
      title: 'Invite an approver or club admin',
      body:
        '<label class="field"><span class="field__label">Role</span><select class="field__input" name="role" data-help="accounts.helperRole">' +
        '<option value="approver">Approver: enters and approves results</option>' +
        '<option value="admin">Club admin: runs the club\'s pages</option></select></label>' +
        '<label class="field"><span class="field__label">Also plays as</span><select class="field__input" name="playerId" data-help="accounts.helperPlayer">' +
        '<option value="">Nobody (not a player)</option>' + unlinked.map(function (p) {
          return '<option value="' + esc(p.playerId) + '">' + esc(p.playerName) + '</option>';
        }).join('') + '</select></label>' +
        '<label class="field"><span class="field__label">Who it is for</span><input class="field__input" name="label" maxlength="80" placeholder="e.g. Bar manager" data-help="accounts.helperLabel">' +
        '<span class="field__hint">A note for your list of codes.</span></label>',
      submitLabel: 'Make code',
      onSubmit: function (fm) {
        var el = fm.elements;
        var role = el.role.value;
        return ApiClient.post('issueInvite', { clubId: club.clubId, role: role, playerId: el.playerId.value, label: el.label.value.trim() || (ROLES[role] + ' invite') })
          .then(function (res) {
            showInvite(ROLES[role] + ' invite',
              'Tap <strong>Share invite</strong> to send the link and the code in one message. The link opens Register with the code filled in; someone who already has an account connects and taps <strong>Join</strong>.',
              res, 'join ' + club.name + ' as ' + (role === 'admin' ? 'a club admin' : 'an approver'));
            return load();
          });
      }
    });
  }

  /* ---------- member actions ---------- */

  function memberById(id) {
    return data.members.filter(function (m) { return m.id === id; })[0] || null;
  }

  function resetCode(m, btn) {
    ConfirmDialog.show({
      title: 'Make a reset code for ' + m.handle + '?',
      message: 'You send them a link that opens Reset password with their nickname and the code filled in, so they can choose a new password. It works for 24 hours.',
      confirmLabel: 'Make code'
    }).then(function (yes) {
      if (!yes) return;
      WorkingIndicator.withWorking(ApiClient.post('issueInvite', { clubId: club.clubId, purpose: 'reset', accountId: m.id, label: 'Reset for ' + m.handle }), 'Making a code…')
        .then(function (res) {
          var link = CodeDialog.resetLink(clubLink(), res.code, m.handle);
          CodeDialog.show({
            title: 'Reset code for ' + m.handle,
            intro: 'Give this to <strong>' + esc(m.handle) + '</strong> yourself. With it they can set a new password.',
            code: res.code, expiresAt: res.expiresAt, link: link,
            shareLabel: 'Share code', message: CodeDialog.resetMessage({ handle: m.handle, link: link, code: res.code, expiresAt: res.expiresAt })
          });
          return load();
        })
        .catch(function (err) { fail(err, btn); });
    });
  }

  function removeMember(m, btn) {
    ConfirmDialog.show({
      title: 'Remove ' + m.handle + ' from the club?',
      message: 'Their account stays, but it is no longer part of this club. Results they entered are kept.',
      confirmLabel: 'Remove',
      danger: true
    }).then(function (yes) {
      if (!yes) return;
      WorkingIndicator.withWorking(ApiClient.post('unlinkAccount', { accountId: m.id }), 'Removing…')
        .then(function () { brief('Removed', btn); return load(); })
        .catch(function (err) { fail(err, btn); });
    });
  }

  function changeRole(m, select) {
    var role = select.value;
    WorkingIndicator.withWorking(ApiClient.post('setClubRole', { accountId: m.id, role: role }), 'Saving…')
      .then(function () {
        brief(m.handle + ' is now ' + ROLES[role].toLowerCase(), select);
        if (m.id === myAccountId()) AccountSession.refresh();
        return load();
      })
      .catch(function (err) { select.value = m.role; fail(err, select); });
  }

  function changePlayer(m, select) {
    var playerId = select.value;
    WorkingIndicator.withWorking(ApiClient.post('setMemberPlayer', { accountId: m.id, playerId: playerId }), 'Saving…')
      .then(function () {
        brief(playerId ? 'Linked' : 'Unlinked', select);
        if (m.id === myAccountId()) AccountSession.refresh();
        return load();
      })
      .catch(function (err) { select.value = m.playerId; fail(err, select); });
  }

  function onClick(ev) {
    var btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    if (act === 'invite-player') {
      var pid = btn.closest('[data-player]').getAttribute('data-player');
      var p = data.players.filter(function (x) { return x.playerId === pid; })[0];
      if (p) invitePlayer(p, btn);
    } else if (act === 'revoke') {
      var id = btn.closest('[data-invite]').getAttribute('data-invite');
      WorkingIndicator.withWorking(ApiClient.post('revokeInvite', { inviteId: id }), 'Cancelling…')
        .then(function () { brief('Code cancelled', btn); return load(); })
        .catch(function (err) { fail(err, btn); });
    } else {
      var m = memberById(btn.closest('[data-account]').getAttribute('data-account'));
      if (!m) return;
      if (act === 'reset') resetCode(m, btn);
      else if (act === 'remove') removeMember(m, btn);
    }
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      return AccountSession.gatePage({ role: 'clubAdmin', content: '#page-content' }).then(function (ok) {
        if (!ok) return;
        var root = document.getElementById('page-content');
        root.addEventListener('click', onClick);
        root.addEventListener('change', function (ev) {
          var isRole = ev.target.classList.contains('js-role');
          if (!isRole && !ev.target.classList.contains('js-player')) return;
          var m = memberById(ev.target.closest('[data-account]').getAttribute('data-account'));
          if (!m) return;
          if (isRole) changeRole(m, ev.target);
          else changePlayer(m, ev.target);
        });
        document.getElementById('helper-invite').addEventListener('click', openHelperInvite);
        return load();
      });
    });
  }

  return { init: init };
})();
