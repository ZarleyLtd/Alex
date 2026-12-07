/**
 * club-accounts.html (club admin): who has an account in the club and with what role, invite
 * codes for players (one per player) and for approvers or club admins, password reset codes,
 * and removing an account from the club.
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
    if (!iso) return '';
    var d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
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

  function membersHtml() {
    if (!data.members.length) return '<p class="muted">No accounts yet. Make an invite code for a player below.</p>';
    var me = myAccountId();
    return '<ul class="admin-rows">' + data.members.map(function (m) {
      var bits = [];
      if (m.playerName) bits.push('Plays as ' + m.playerName);
      else bits.push('Not linked to a player');
      if (m.lastSeenAt) bits.push('last seen ' + when(m.lastSeenAt));
      return '<li class="admin-row" data-account="' + esc(m.id) + '"><div class="admin-row__main">' +
        '<span class="admin-row__name">' + esc(m.handle) + '</span>' +
        (m.id === me ? ' <span class="badge">You</span>' : '') +
        (m.isAdmin ? ' <span class="badge badge--brass">Main admin</span>' : '') +
        (m.disabled ? ' <span class="badge badge--suspended">Disabled</span>' : '') +
        '<span class="admin-row__meta">' + esc(bits.join(' · ')) + '</span></div>' +
        '<div class="admin-row__actions">' + roleSelect(m) +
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

  function showCode(title, intro, code, expiresAt, withLink) {
    var link = clubLink();
    var form = AccountSession.openDialog({
      title: title,
      body: '<p>' + intro + '</p>' +
        '<div class="code-box" data-help="accounts.code">' + esc(code) + '</div>' +
        '<div class="copy-row"><button type="button" class="btn btn--small js-copy-code">Copy code</button></div>' +
        (withLink ? '<p class="small">Club link:</p><div class="copy-row"><input class="field__input" readonly value="' + esc(link) + '"><button type="button" class="btn btn--small js-copy-link">Copy link</button></div>' : '') +
        '<p class="muted small">Works once, until ' + esc(when(expiresAt)) + '. It is shown only now: if it is lost, make a new one.</p>',
      cancelLabel: 'Done'
    });
    var copy = function (text, btn) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { brief('Copied', btn); }, function () { brief('Select it and copy', btn); });
      } else brief('Select it and copy', btn);
    };
    form.querySelector('.js-copy-code').addEventListener('click', function (ev) { copy(code, ev.currentTarget); });
    var cl = form.querySelector('.js-copy-link');
    if (cl) cl.addEventListener('click', function (ev) { copy(link, ev.currentTarget); });
  }

  function invitePlayer(p, btn) {
    btn.disabled = true;
    WorkingIndicator.withWorking(ApiClient.post('issueInvite', { clubId: club.clubId, role: 'player', playerId: p.playerId, label: 'Invite for ' + p.playerName }), 'Making a code…')
      .then(function (res) {
        showCode('Invite for ' + p.playerName,
          'Send this code and the club link to ' + esc(p.playerName) + '. They open the link, tap <strong>Connect</strong>, then <strong>Register with an invite code</strong>, and their account is linked to them as a player.',
          res.code, res.expiresAt, true);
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
            showCode(ROLES[role] + ' invite',
              'Send this code and the club link. They tap <strong>Connect</strong>, then <strong>Register with an invite code</strong>. Someone who already has an account uses <strong>Join another club</strong> in their account menu instead.',
              res.code, res.expiresAt, true);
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
      message: 'They use it on the Connect dialog (Forgot password) to choose a new password. It works for 24 hours.',
      confirmLabel: 'Make code'
    }).then(function (yes) {
      if (!yes) return;
      WorkingIndicator.withWorking(ApiClient.post('issueInvite', { clubId: club.clubId, purpose: 'reset', accountId: m.id, label: 'Reset for ' + m.handle }), 'Making a code…')
        .then(function (res) {
          showCode('Reset code for ' + m.handle, 'Give this to <strong>' + esc(m.handle) + '</strong> yourself. With it they can set a new password.', res.code, res.expiresAt, false);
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
          if (!ev.target.classList.contains('js-role')) return;
          var m = memberById(ev.target.closest('[data-account]').getAttribute('data-account'));
          if (m) changeRole(m, ev.target);
        });
        document.getElementById('helper-invite').addEventListener('click', openHelperInvite);
        return load();
      });
    });
  }

  return { init: init };
})();
