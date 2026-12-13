/**
 * master-accounts.html (main admin): every account across all clubs. Make or remove main
 * admins, disable or enable an account (disabling signs it out everywhere), make a password
 * reset code, add an account to a club, and invite new main admins.
 */
var MasterAccountsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var ROLES = { player: 'Player', approver: 'Approver', admin: 'Club admin' };
  var accounts = [];
  var invites = [];
  var clubs = null;

  function brief(text, anchor) {
    BriefMessage.show(text, anchor || document.body, { durationMs: 1400 });
  }

  function fail(err, anchor) {
    BriefMessage.show(err.message || String(err), anchor || document.body, { durationMs: 2600 });
  }

  function when(iso) {
    return Formatters.formatDate(iso);
  }

  function myId() {
    var a = AccountSession.account();
    return a ? String(a.id) : '';
  }

  /* ---------- render ---------- */

  function row(a) {
    var me = a.id === myId();
    var clubsText = a.clubs.length
      ? a.clubs.map(function (c) { return c.clubName + ' (' + ROLES[c.role] + (c.playerName ? ', ' + c.playerName : '') + ')'; }).join('; ')
      : 'No club';
    return '<li class="admin-row' + (a.disabled ? ' is-retired' : '') + '" data-account="' + esc(a.id) + '"><div class="admin-row__main">' +
      '<span class="admin-row__name">' + esc(a.handle) + '</span>' +
      (me ? ' <span class="badge">You</span>' : '') +
      (a.isAdmin ? ' <span class="badge badge--brass">Main admin</span>' : '') +
      (a.disabled ? ' <span class="badge badge--suspended">Disabled</span>' : '') +
      '<span class="admin-row__meta">' + esc(clubsText) + '</span>' +
      '<span class="admin-row__meta">Joined ' + esc(when(a.createdAt)) + (a.lastSeenAt ? ' · last seen ' + esc(when(a.lastSeenAt)) : '') + '</span>' +
      '</div><div class="admin-row__actions">' +
      '<button type="button" class="btn btn--small" data-act="link" data-help="master.link">Add to club</button>' +
      '<button type="button" class="btn btn--small" data-act="reset" data-help="master.reset">Reset code</button>' +
      (me ? '' :
        '<button type="button" class="btn btn--small btn--quiet" data-act="admin" data-help="master.admin">' + (a.isAdmin ? 'Remove main admin' : 'Make main admin') + '</button>' +
        '<button type="button" class="btn btn--small btn--quiet" data-act="disable" data-help="master.disable">' + (a.disabled ? 'Enable' : 'Disable') + '</button>') +
      '</div></li>';
  }

  function render() {
    var q = document.getElementById('account-search').value.trim().toLowerCase();
    var list = accounts.filter(function (a) {
      return !q || a.handle.indexOf(q) !== -1 || a.clubs.some(function (c) {
        return c.clubName.toLowerCase().indexOf(q) !== -1 || c.playerName.toLowerCase().indexOf(q) !== -1;
      });
    });
    document.getElementById('account-count').textContent = accounts.length + ' account' + (accounts.length === 1 ? '' : 's') + '.';
    document.getElementById('account-list').innerHTML = list.length
      ? '<ul class="admin-rows">' + list.map(row).join('') + '</ul>'
      : '<p class="muted">' + (accounts.length ? 'No accounts match.' : 'No accounts yet.') + '</p>';
    document.getElementById('admin-invites').innerHTML = invites.length
      ? '<ul class="admin-rows">' + invites.map(function (i) {
        return '<li class="admin-row" data-invite="' + esc(i.id) + '"><div class="admin-row__main">' +
          '<span class="admin-row__name">' + esc(i.label || 'Main admin invite') + '</span>' +
          '<span class="admin-row__meta">Made ' + esc(when(i.createdAt)) + ', until ' + esc(when(i.expiresAt)) + '</span></div>' +
          '<div class="admin-row__actions"><button type="button" class="btn btn--small btn--quiet" data-act="revoke" data-help="accounts.revoke">Cancel code</button></div></li>';
      }).join('') + '</ul>'
      : '<p class="muted">No unused main admin codes.</p>';
  }

  function load() {
    return ApiClient.post('listAccounts', {}, '').then(function (res) {
      accounts = res.accounts || [];
      invites = res.adminInvites || [];
      render();
    }).catch(function (err) {
      document.getElementById('account-list').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
    });
  }

  function find(id) {
    return accounts.filter(function (a) { return a.id === id; })[0] || null;
  }

  /* ---------- actions ---------- */

  function toggleAdmin(a, btn) {
    var make = !a.isAdmin;
    ConfirmDialog.show({
      title: (make ? 'Make ' : 'Remove ') + a.handle + (make ? ' a main admin?' : ' as main admin?'),
      message: make ? 'A main admin can open and change every club, and these master pages.' : 'They keep their club roles.',
      confirmLabel: make ? 'Make main admin' : 'Remove',
      danger: !make
    }).then(function (yes) {
      if (!yes) return;
      WorkingIndicator.withWorking(ApiClient.post('setAccountAdmin', { accountId: a.id, isAdmin: make }, ''), 'Saving…')
        .then(function () { brief('Saved', btn); return load(); })
        .catch(function (err) { fail(err, btn); });
    });
  }

  function toggleDisabled(a, btn) {
    var disable = !a.disabled;
    ConfirmDialog.show({
      title: (disable ? 'Disable ' : 'Enable ') + a.handle + '?',
      message: disable ? 'They are signed out everywhere and can\'t connect until enabled again. Their clubs and results are kept.' : 'They can connect again.',
      confirmLabel: disable ? 'Disable' : 'Enable',
      danger: disable
    }).then(function (yes) {
      if (!yes) return;
      WorkingIndicator.withWorking(ApiClient.post('setAccountDisabled', { accountId: a.id, disabled: disable }, ''), 'Saving…')
        .then(function () { brief('Saved', btn); return load(); })
        .catch(function (err) { fail(err, btn); });
    });
  }

  function resetCode(a, btn) {
    WorkingIndicator.withWorking(ApiClient.post('issueInvite', { purpose: 'reset', accountId: a.id, label: 'Reset for ' + a.handle }, ''), 'Making a code…')
      .then(function (res) {
        var link = CodeDialog.resetLink('index.html', res.code, a.handle);
        CodeDialog.show({
          title: 'Reset code for ' + a.handle,
          intro: 'Give this to <strong>' + esc(a.handle) + '</strong>. The link opens <strong>Reset password</strong> with their nickname and the code filled in. It works for 24 hours.',
          code: res.code,
          expiresAt: res.expiresAt,
          link: link,
          shareLabel: 'Share code', message: CodeDialog.resetMessage({ handle: a.handle, link: link, code: res.code, expiresAt: res.expiresAt })
        });
      })
      .catch(function (err) { fail(err, btn); });
  }

  function loadClubs() {
    if (clubs) return Promise.resolve(clubs);
    return ApiClient.post('listClubs', {}, '').then(function (res) { clubs = res.clubs || []; return clubs; });
  }

  function openLink(a) {
    loadClubs().then(function (list) {
      if (!list.length) { fail(new Error('There are no clubs yet.')); return; }
      var form = AccountSession.openDialog({
        title: 'Add ' + a.handle + ' to a club',
        body:
          '<label class="field"><span class="field__label">Club</span><select class="field__input" name="clubId" data-help="master.linkClub">' +
          list.map(function (c) { return '<option value="' + esc(c.clubId) + '">' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
          '<label class="field"><span class="field__label">Role</span><select class="field__input" name="role" data-help="accounts.role">' +
          '<option value="player">Player</option><option value="approver">Approver</option><option value="admin">Club admin</option></select></label>' +
          '<label class="field"><span class="field__label">Plays as</span><select class="field__input" name="playerId" data-help="master.linkPlayer"><option value="">Loading…</option></select>' +
          '<span class="field__hint">Required for the Player role. If they are already in the club, this changes their role.</span></label>',
        submitLabel: 'Add',
        onSubmit: function (fm) {
          var el = fm.elements;
          if (el.role.value === 'player' && !el.playerId.value) throw new Error('Choose the player, or pick another role.');
          return ApiClient.post('linkAccount', { accountId: a.id, clubId: el.clubId.value, role: el.role.value, playerId: el.playerId.value }, '')
            .then(function () {
              AccountSession.closeDialog();
              brief(a.handle + ' added');
              return load();
            });
        }
      });
      var fillPlayers = function () {
        var sel = form.elements.playerId;
        sel.innerHTML = '<option value="">Loading…</option>';
        ApiClient.get('getPlayers', null, form.elements.clubId.value).then(function (res) {
          sel.innerHTML = '<option value="">Nobody</option>' + (res.players || []).filter(function (p) { return p.active && !p.claimed; }).map(function (p) {
            return '<option value="' + esc(p.playerId) + '">' + esc(p.playerName) + '</option>';
          }).join('');
        }).catch(function () { sel.innerHTML = '<option value="">Nobody</option>'; });
      };
      form.elements.clubId.addEventListener('change', fillPlayers);
      fillPlayers();
    }).catch(function (err) { fail(err); });
  }

  function inviteAdmin() {
    AccountSession.openDialog({
      title: 'Invite a main admin',
      body: '<p class="account-dialog__hint">A main admin can open and change every club. Someone with an account already uses <strong>Join another club</strong> in their account menu with the code.</p>' +
        '<label class="field"><span class="field__label">Who it is for</span><input class="field__input" name="label" maxlength="80" data-help="accounts.helperLabel"></label>',
      submitLabel: 'Make code',
      onSubmit: function (fm) {
        var label = fm.elements.label.value.trim() || 'Main admin invite';
        return ApiClient.post('issueInvite', { makeAdmin: true, label: label }, '').then(function (res) {
          var link = CodeDialog.inviteLink('index.html', res.code);
          CodeDialog.show({
            title: 'Main admin invite',
            intro: 'Tap <strong>Share invite</strong> to send the link and the code in one message. The link opens Register with the code filled in.',
            code: res.code,
            expiresAt: res.expiresAt,
            link: link,
            message: CodeDialog.inviteMessage({ what: 'become a main admin', link: link, code: res.code, expiresAt: res.expiresAt })
          });
          return load();
        });
      }
    });
  }

  function onClick(ev) {
    var btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    if (act === 'revoke') {
      var id = btn.closest('[data-invite]').getAttribute('data-invite');
      WorkingIndicator.withWorking(ApiClient.post('revokeInvite', { inviteId: id }, ''), 'Cancelling…')
        .then(function () { brief('Code cancelled', btn); return load(); })
        .catch(function (err) { fail(err, btn); });
      return;
    }
    var a = find(btn.closest('[data-account]').getAttribute('data-account'));
    if (!a) return;
    if (act === 'admin') toggleAdmin(a, btn);
    else if (act === 'disable') toggleDisabled(a, btn);
    else if (act === 'reset') resetCode(a, btn);
    else if (act === 'link') openLink(a);
  }

  function init() {
    AccountSession.gatePage({ role: 'admin', content: '#master-accounts-root' }).then(function (ok) {
      if (!ok) return;
      document.getElementById('master-accounts-root').addEventListener('click', onClick);
      document.getElementById('account-search').addEventListener('input', render);
      document.getElementById('admin-invite').addEventListener('click', inviteAdmin);
      return load();
    });
  }

  return { init: init };
})();
