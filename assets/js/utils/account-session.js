/**
 * Connect-style user accounts (cursor-sites-shared/account/USER_ACCOUNT.md), ported from theGolfApp.
 *
 * - Guests can view every club page; Connect (nickname + password) adds identity.
 * - Roles: main admin (account.isAdmin, every club) and, per club, admin (club admin), approver or
 *   player. One account can belong to many clubs; the account menu switches between them.
 * - The session token and account summary live in localStorage and are re-checked with whoAmI.
 * - Fires `alex-account-change` on window whenever the session changes.
 *
 * UI wording: the username is called "Nickname" (API field `handle`).
 * Load after app-config.js and api-client.js.
 */
(function (global) {
  'use strict';

  var TOKEN_KEY = 'alex_session_token';
  var ACCOUNT_KEY = 'alex_session_account';
  var CHECKED_KEY = 'alex_session_checked_at';
  var EVENT_NAME = 'alex-account-change';
  var RECHECK_MS = 5 * 60 * 1000;

  /** Club admin pages for the account menu, added as they are built. */
  var CLUB_ADMIN_LINKS = [
    { page: 'competitions.html', label: 'Competitions' },
    { page: 'players.html', label: 'Players' },
    { page: 'fees.html', label: 'Entry fees' },
    { page: 'approvals.html', label: 'Approvals' },
    { page: 'club-accounts.html', label: 'Accounts' },
    { page: 'club-settings.html', label: 'Club settings' }
  ];

  var dialog = null;
  var onKeyDown = null;
  var onClose = null;
  var readyPromise = null;

  /* ---------- storage ---------- */

  function token() {
    try {
      return global.localStorage.getItem(TOKEN_KEY) || '';
    } catch (e) {
      return '';
    }
  }

  function account() {
    try {
      var raw = global.localStorage.getItem(ACCOUNT_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      return parsed && parsed.id && parsed.handle ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function isSignedIn() {
    return !!(token() && account());
  }

  function dispatchChange() {
    refreshChrome();
    try {
      global.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { account: account() } }));
    } catch (e) {}
  }

  function store(newToken, acc) {
    try {
      if (newToken) global.localStorage.setItem(TOKEN_KEY, newToken);
      global.localStorage.setItem(ACCOUNT_KEY, JSON.stringify(acc));
      global.sessionStorage.setItem(CHECKED_KEY, String(Date.now()));
    } catch (e) {}
    dispatchChange();
  }

  function clearLocal() {
    try {
      global.localStorage.removeItem(TOKEN_KEY);
      global.localStorage.removeItem(ACCOUNT_KEY);
      global.sessionStorage.removeItem(CHECKED_KEY);
    } catch (e) {}
  }

  /** The server says the session is gone (expired, reset, disabled). */
  function expire() {
    var had = isSignedIn();
    clearLocal();
    if (had) dispatchChange();
  }

  /* ---------- roles ---------- */

  function currentClubId() {
    return typeof AppConfig !== 'undefined' ? AppConfig.getClubId() : '';
  }

  function isAdmin() {
    var acc = isSignedIn() ? account() : null;
    return !!(acc && acc.isAdmin);
  }

  function membership(clubId) {
    var acc = isSignedIn() ? account() : null;
    var cid = String(clubId || currentClubId()).toLowerCase();
    if (!acc || !cid || !acc.clubs) return null;
    for (var i = 0; i < acc.clubs.length; i++) {
      if (String(acc.clubs[i].clubId).toLowerCase() === cid) return acc.clubs[i];
    }
    return null;
  }

  /** 'admin' | 'approver' | 'player' | '' for the club (the main admin's own membership aside). */
  function roleIn(clubId) {
    var m = membership(clubId);
    return m ? m.role : '';
  }

  /** Club admin of the club, or the main admin. */
  function isClubAdmin(clubId) {
    return isAdmin() || roleIn(clubId) === 'admin';
  }

  /** May approve results in the club: approvers, club admins and the main admin. */
  function isApprover(clubId) {
    var role = roleIn(clubId);
    return isAdmin() || role === 'admin' || role === 'approver';
  }

  /** The signed-in account's player in the club, or null. */
  function playerFor(clubId) {
    var m = membership(clubId);
    return m && m.playerId ? { playerId: m.playerId, playerName: m.playerName } : null;
  }

  function roleLabel(role) {
    return role === 'admin' ? 'Club admin' : role === 'approver' ? 'Approver' : 'Player';
  }

  /* ---------- server calls ---------- */

  function post(action, data) {
    return ApiClient.post(action, data || {}, currentClubId());
  }

  /** Re-check the stored session (at most every few minutes per tab). Resolves when known. */
  function ready() {
    if (readyPromise) return readyPromise;
    if (!token()) {
      readyPromise = Promise.resolve(null);
      return readyPromise;
    }
    var last = 0;
    try {
      last = parseInt(global.sessionStorage.getItem(CHECKED_KEY) || '0', 10) || 0;
    } catch (e) {}
    if (account() && Date.now() - last < RECHECK_MS) {
      readyPromise = Promise.resolve(account());
      return readyPromise;
    }
    readyPromise = post('whoAmI', {})
      .then(function (res) {
        store(null, res.account);
        return res.account;
      })
      .catch(function (err) {
        // Only drop the session when the server rejected it; keep it through network errors.
        if (err && (err.code === 'AUTH_REQUIRED' || err.code === 'FORBIDDEN')) expire();
        return account();
      });
    return readyPromise;
  }

  /** Re-read the account from the server now (e.g. after its club links changed). */
  function refresh() {
    readyPromise = null;
    try {
      global.sessionStorage.removeItem(CHECKED_KEY);
    } catch (e) {}
    return ready();
  }

  function signOut() {
    var t = token();
    clearLocal();
    dispatchChange();
    if (t) {
      var body = new URLSearchParams();
      body.append('data', JSON.stringify({ action: 'signOut', clubId: '', sessionToken: t, data: {} }));
      try {
        fetch(AppConfig.apiUrl, { method: 'POST', body: body }).catch(function () {});
      } catch (e) {}
    }
  }

  /* ---------- navigation ---------- */

  function currentFile() {
    return (global.location.pathname || '').replace(/^.*\//, '') || 'index.html';
  }

  /** URL of the current page for another club (falls back to the club's Home). */
  function switchUrl(clubId) {
    var file = currentFile();
    var page = AppConfig.clubPages.indexOf(file) !== -1 && file.indexOf('master-') !== 0 ? file : 'index.html';
    return AppConfig.pageUrl(page, null, clubId);
  }

  /**
   * After connecting or registering on the landing page (no club in the URL): open the account's
   * only club, or send a main admin with no club to the Clubs page. Returns true when navigating.
   */
  function goSomewhereUseful(acc) {
    if (!acc || currentClubId() || currentFile() !== 'index.html') return false;
    var clubs = acc.clubs || [];
    if (clubs.length === 1) {
      global.location.href = AppConfig.pageUrl('index.html', null, clubs[0].clubId);
      return true;
    }
    if (acc.isAdmin && !clubs.length) {
      global.location.href = 'master-clubs.html';
      return true;
    }
    return false;
  }

  /* ---------- dialogs ---------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function brief(text, anchor) {
    if (global.BriefMessage && typeof global.BriefMessage.show === 'function') {
      global.BriefMessage.show(text, anchor || document.querySelector('.js-account-chip') || document.body, { durationMs: 1400 });
    }
  }

  function closeMobileNav() {
    if (global.SiteNav && typeof global.SiteNav.close === 'function') global.SiteNav.close();
  }

  function closeDialog() {
    if (onKeyDown) {
      document.removeEventListener('keydown', onKeyDown);
      onKeyDown = null;
    }
    if (dialog && dialog.parentNode) dialog.parentNode.removeChild(dialog);
    dialog = null;
    var after = onClose;
    onClose = null;
    if (after) after();
  }

  /**
   * Open a modal card. opts: { title, headerAside (html), body (html), submitLabel, cancelLabel,
   *   submitKind ('save' default: a gold button, as it changes data; 'go': green, for one that doesn't),
   *   onSubmit(form, btn) -> Promise (reject to show the error), footer (html), className,
   *   onClose() called once when the dialog goes, however it is closed }
   * Returns the form element.
   */
  function openDialog(opts) {
    closeDialog();
    onClose = opts.onClose || null;
    closeMobileNav();
    dialog = document.createElement('div');
    dialog.className = 'account-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'account-dialog-title');
    dialog.innerHTML =
      '<form class="account-dialog__card' + (opts.className ? ' ' + esc(opts.className) : '') + '" novalidate>' +
      '<div class="account-dialog__head">' +
      '<h2 id="account-dialog-title" class="account-dialog__title">' + esc(opts.title) + '</h2>' +
      (opts.headerAside ? '<div class="account-dialog__aside">' + opts.headerAside + '</div>' : '') +
      '</div>' +
      '<div class="account-dialog__body">' + (opts.body || '') + '</div>' +
      '<p class="account-dialog__error" role="alert" hidden></p>' +
      '<div class="account-dialog__actions">' +
      '<button type="button" class="btn btn--quiet account-dialog__cancel">' +
      esc(opts.cancelLabel || (opts.submitLabel ? 'Cancel' : 'Close')) + '</button>' +
      (opts.submitLabel ? '<button type="submit" class="btn ' + (opts.submitKind === 'go' ? 'btn--primary' : 'btn--save') + ' account-dialog__submit">' + esc(opts.submitLabel) + '</button>' : '') +
      '</div>' +
      (opts.footer ? '<div class="account-dialog__footer">' + opts.footer + '</div>' : '') +
      '</form>';
    document.body.appendChild(dialog);
    var form = dialog.querySelector('form');
    var submitBtn = dialog.querySelector('.account-dialog__submit');
    dialog.querySelector('.account-dialog__cancel').addEventListener('click', closeDialog);
    dialog.addEventListener('mousedown', function (ev) {
      if (ev.target === dialog) closeDialog();
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!opts.onSubmit || !submitBtn || submitBtn.disabled) return;
      showError('');
      submitBtn.disabled = true;
      var work = Promise.resolve().then(function () { return opts.onSubmit(form, submitBtn); });
      if (global.WorkingIndicator) work = global.WorkingIndicator.withWorking(work, 'Working…');
      work
        .catch(function (err) { showError(err && err.message ? err.message : String(err)); })
        .then(function () { if (submitBtn) submitBtn.disabled = false; });
    });
    onKeyDown = function (ev) {
      if (ev.key === 'Escape' && !document.querySelector('.confirm-dialog')) {
        ev.preventDefault();
        closeDialog();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    setTimeout(function () {
      var first = form.querySelector('input:not([type=hidden]):not([type=radio]):not([type=checkbox]), select, textarea');
      if (first) first.focus();
    }, 0);
    return form;
  }

  function showError(msg) {
    var el = dialog && dialog.querySelector('.account-dialog__error');
    if (!el) return;
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function field(name, label, type, autocomplete, extra) {
    return '<label class="field"><span class="field__label">' + esc(label) + '</span>' +
      '<input class="field__input" name="' + name + '" type="' + type + '" autocomplete="' + autocomplete + '"' +
      ' autocapitalize="off" spellcheck="false"' + (extra || '') + ' /></label>';
  }

  function val(form, name) {
    var el = form.elements[name];
    return el ? String(el.value || '').trim() : '';
  }

  function wireLinks(form) {
    form.querySelectorAll('[data-account-open]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var which = a.getAttribute('data-account-open');
        if (which === 'connect') openConnect();
        else if (which === 'register') openRegister();
        else if (which === 'reset') openReset();
      });
    });
  }

  function openConnect() {
    var form = openDialog({
      title: 'Connect',
      body:
        field('handle', 'Nickname', 'text', 'username', ' maxlength="20" data-help="account.handle"') +
        field('password', 'Password', 'password', 'current-password', ' maxlength="72" data-help="account.password"'),
      headerAside: '<a href="#" data-account-open="register" data-help="account.registerLink">Register with an invite code</a>',
      submitLabel: 'Connect',
      submitKind: 'go',
      footer: '<a href="#" data-account-open="reset" data-help="account.resetLink">Forgot password?</a>',
      onSubmit: function (f) {
        return post('connect', { handle: val(f, 'handle'), password: f.elements.password.value })
          .then(function (res) {
            store(res.sessionToken, res.account);
            closeDialog();
            if (goSomewhereUseful(res.account)) return;
            brief('Connected as ' + res.account.handle);
          });
      }
    });
    wireLinks(form);
  }

  function describeInvite(inv) {
    if (!inv) return '';
    var parts = [];
    if (inv.playerName) parts.push('For <strong>' + esc(inv.playerName) + '</strong>');
    if (inv.clubName) parts.push((parts.length ? 'at ' : 'Joins ') + '<strong>' + esc(inv.clubName) + '</strong>');
    if (inv.clubName && inv.role === 'admin') parts.push('as club admin');
    if (inv.clubName && inv.role === 'approver') parts.push('as approver');
    var text = parts.join(' ');
    if (inv.makeAdmin) text += (text ? ', with ' : 'Gives ') + 'main admin access';
    return text + '.';
  }

  /** A second password box must match the first (throws for openDialog to show). */
  function checkSame(form, first, second) {
    if (form.elements[first].value !== form.elements[second].value) {
      throw new Error('The two passwords don\'t match. Type the same password in both boxes.');
    }
  }

  function wireInvitePreview(form, code) {
    var input = form.elements.inviteCode;
    var out = form.querySelector('.account-dialog__invite');
    var lastCode = '';
    if (code) {
      input.value = code;
      setTimeout(function () {
        preview();
        var next = form.elements.handle;
        if (next) next.focus();
      }, 0);
    }
    function preview() {
      var code = String(input.value || '').trim();
      if (!code || code === lastCode) return;
      lastCode = code;
      out.textContent = 'Checking code…';
      post('previewInvite', { inviteCode: code })
        .then(function (res) { out.innerHTML = describeInvite(res.invite); })
        .catch(function (err) { out.textContent = err.message || 'Invite code not recognised'; });
    }
    input.addEventListener('blur', preview);
    input.addEventListener('input', function () {
      if (String(input.value || '').replace(/[\s-]/g, '').length >= 8) preview();
    });
  }

  /** Register; `code` (from an invite link) fills in the invite code. */
  function openRegister(code) {
    var form = openDialog({
      title: 'Register',
      body:
        '<p class="account-dialog__hint">' + (code ? 'Your invite code is filled in. Choose a nickname and a password.' : 'Your club admin gives you a one-time invite code.') + '</p>' +
        field('inviteCode', 'Invite code', 'text', 'off', ' maxlength="12" data-help="account.inviteCode"') +
        '<p class="account-dialog__invite" aria-live="polite"></p>' +
        field('handle', 'Choose a nickname', 'text', 'username', ' maxlength="20" data-help="account.handle"') +
        '<p class="account-dialog__hint">3 to 20 letters or digits, no spaces. Others will see it.</p>' +
        field('password', 'Choose a password', 'password', 'new-password', ' maxlength="72" data-help="account.password"') +
        '<p class="account-dialog__hint">At least 8 characters.</p>' +
        field('password2', 'Type the password again', 'password', 'new-password', ' maxlength="72" data-help="account.password2"'),
      submitLabel: 'Register',
      footer: '<a href="#" data-account-open="connect">Already registered? Connect</a>',
      onSubmit: function (f) {
        checkSame(f, 'password', 'password2');
        return post('register', {
          inviteCode: val(f, 'inviteCode'),
          handle: val(f, 'handle'),
          password: f.elements.password.value
        }).then(function (res) {
          store(res.sessionToken, res.account);
          closeDialog();
          if (goSomewhereUseful(res.account)) return;
          brief('Welcome, ' + res.account.handle);
        });
      }
    });
    wireInvitePreview(form, code);
    wireLinks(form);
  }

  /** Reset password; `link` ({ code, handle }, from a reset link) fills both in. */
  function openReset(link) {
    var other = link && link.handle && isSignedIn() && account().handle.toLowerCase() !== String(link.handle).toLowerCase()
      ? account().handle : '';
    var hint = !link ? 'Ask your club admin for a one-time reset code.'
      : 'Your nickname and reset code are filled in. Choose a new password.' +
        (other ? ' You are connected as <strong>' + esc(other) + '</strong> on this device; resetting connects you as <strong>' + esc(link.handle) + '</strong> instead.' : '');
    var form = openDialog({
      title: 'Reset password',
      body:
        '<p class="account-dialog__hint">' + hint + '</p>' +
        field('handle', 'Nickname', 'text', 'username', ' maxlength="20"') +
        field('resetCode', 'Reset code', 'text', 'off', ' maxlength="12" data-help="account.resetCode"') +
        field('newPassword', 'New password', 'password', 'new-password', ' maxlength="72"') +
        field('newPassword2', 'Type the new password again', 'password', 'new-password', ' maxlength="72" data-help="account.password2"'),
      submitLabel: 'Reset',
      footer: '<a href="#" data-account-open="connect">Back to Connect</a>',
      onSubmit: function (f) {
        checkSame(f, 'newPassword', 'newPassword2');
        var handle = val(f, 'handle');
        var pw = f.elements.newPassword.value;
        return post('resetPassword', { handle: handle, resetCode: val(f, 'resetCode'), newPassword: pw })
          .then(function () { return post('connect', { handle: handle, password: pw }); })
          .then(function (res) {
            store(res.sessionToken, res.account);
            closeDialog();
            if (goSomewhereUseful(res.account)) return;
            brief('Password changed');
          });
      }
    });
    if (link) {
      form.elements.handle.value = link.handle || '';
      form.elements.resetCode.value = link.code;
      setTimeout(function () { form.elements[link.handle ? 'newPassword' : 'handle'].focus(); }, 0);
    }
    wireLinks(form);
  }

  /** Join another club with an invite code; `code` (from an invite link) fills it in. */
  function openJoinClub(code) {
    openDialog({
      title: 'Join another club',
      body:
        '<p class="account-dialog__hint">' + (code ? 'You opened an invite link and are connected as <strong>' + esc(account().handle) + '</strong>. Tap Join to add this to your account.' : 'Enter the invite code from that club\'s admin. It links your account to your player there, or gives you a role.') + '</p>' +
        field('inviteCode', 'Invite code', 'text', 'off', ' maxlength="12" data-help="account.inviteCode"') +
        '<p class="account-dialog__invite" aria-live="polite"></p>',
      submitLabel: 'Join',
      onSubmit: function (f) {
        return post('redeemInvite', { inviteCode: val(f, 'inviteCode') }).then(function (res) {
          store(null, res.account);
          closeDialog();
          brief('Club added');
        });
      }
    });
    wireInvitePreview(dialog.querySelector('form'), code);
  }

  /**
   * An invite link (?invite=<code>): open Register with the code filled in, or Join another club
   * when already connected. A reset link (?reset=<code>&handle=<nickname>): open Reset password
   * with both filled in. The code is taken out of the address so a reload doesn't reopen it.
   */
  function openCodeFromLink() {
    var url;
    try { url = new URL(global.location.href); } catch (e) { return; }
    var invite = String(url.searchParams.get('invite') || '').trim();
    var reset = String(url.searchParams.get('reset') || '').trim();
    var handle = String(url.searchParams.get('handle') || '').trim();
    if (!invite && !reset) return;
    ['invite', 'reset', 'handle'].forEach(function (k) { url.searchParams.delete(k); });
    try { global.history.replaceState(null, '', url.pathname + url.search + url.hash); } catch (e) {}
    if (reset) openReset({ code: reset, handle: handle });
    else if (isSignedIn()) openJoinClub(invite);
    else openRegister(invite);
  }

  function openChangePassword() {
    openDialog({
      title: 'Change password',
      body:
        field('currentPassword', 'Current password', 'password', 'current-password', ' maxlength="72"') +
        field('newPassword', 'New password', 'password', 'new-password', ' maxlength="72"') +
        '<p class="account-dialog__hint">At least 8 characters.</p>' +
        field('newPassword2', 'Type the new password again', 'password', 'new-password', ' maxlength="72" data-help="account.password2"') +
        '<p class="account-dialog__hint">Your other devices are signed out; this one stays connected.</p>',
      submitLabel: 'Change',
      onSubmit: function (f) {
        checkSame(f, 'newPassword', 'newPassword2');
        return post('changePassword', {
          currentPassword: f.elements.currentPassword.value,
          newPassword: f.elements.newPassword.value
        }).then(function () {
          closeDialog();
          brief('Password changed');
        });
      }
    });
  }

  function openAccountMenu() {
    var acc = account();
    if (!acc) return openConnect();
    var cid = currentClubId();
    var items = '';
    (acc.clubs || []).forEach(function (m) {
      var current = String(m.clubId).toLowerCase() === cid;
      var who = (m.playerName ? esc(m.playerName) + ' · ' : '') + roleLabel(m.role) +
        (m.clubStatus === 'suspended' ? ' · suspended' : '');
      items += current
        ? '<li class="account-menu__club is-current"><span>' + esc(m.clubName) + '</span><small>' + who + ' · this club</small></li>'
        : '<li class="account-menu__club"><a href="' + esc(switchUrl(m.clubId)) + '">' + esc(m.clubName) + '</a><small>' + who + '</small></li>';
    });
    var html = '';
    if (items) {
      html += '<p class="account-menu__heading">' + (acc.clubs.length > 1 ? 'Your clubs' : 'Your club') + '</p>' +
        '<ul class="account-menu__list">' + items + '</ul>';
    } else {
      html += '<p class="account-dialog__hint">Your account is not part of a club yet.</p>';
    }
    var mine = cid && playerFor(cid);
    if (mine) {
      html += '<ul class="account-menu__actions"><li><a href="' + esc(AppConfig.pageUrl('player.html', { player: mine.playerId })) + '">My page</a></li></ul>';
    }
    if (cid && isClubAdmin(cid) && CLUB_ADMIN_LINKS.length) {
      html += '<p class="account-menu__heading">Club admin</p><ul class="account-menu__actions">';
      CLUB_ADMIN_LINKS.forEach(function (l) {
        html += '<li><a href="' + esc(AppConfig.pageUrl(l.page)) + '">' + esc(l.label) + '</a></li>';
      });
      html += '</ul>';
    }
    if (acc.isAdmin) {
      html += '<p class="account-menu__heading">Main admin</p><ul class="account-menu__actions">' +
        '<li><a href="' + esc(AppConfig.pageUrl('master-clubs.html')) + '">Clubs</a></li>' +
        '<li><a href="' + esc(AppConfig.pageUrl('master-accounts.html')) + '">All accounts</a></li>' +
        '</ul>';
    }
    html += '<ul class="account-menu__actions account-menu__actions--account">' +
      '<li><a href="#" class="js-account-join">Join another club (invite code)</a></li>' +
      '<li><a href="#" class="js-account-password">Change password</a></li>' +
      '<li><a href="#" class="js-account-sign-out">Sign out</a></li>' +
      '</ul>';
    var form = openDialog({ title: 'Connected as ' + acc.handle, body: html });
    form.classList.add('account-menu');
    form.querySelector('.js-account-join').addEventListener('click', function (e) {
      e.preventDefault();
      openJoinClub();
    });
    form.querySelector('.js-account-password').addEventListener('click', function (e) {
      e.preventDefault();
      openChangePassword();
    });
    form.querySelector('.js-account-sign-out').addEventListener('click', function (e) {
      e.preventDefault();
      closeDialog();
      signOut();
      brief('Signed out');
    });
  }

  /* ---------- chrome ---------- */

  function refreshChrome() {
    var acc = isSignedIn() ? account() : null;
    var cid = currentClubId();
    var els = document.querySelectorAll('.js-account-chip');
    for (var i = 0; i < els.length; i++) {
      els[i].textContent = acc ? acc.handle : 'Connect';
      els[i].classList.toggle('is-signed-in', !!acc);
      els[i].setAttribute('aria-label', acc ? 'Account: ' + acc.handle : 'Connect');
    }
    var body = document.body;
    if (!body) return;
    body.classList.toggle('account-signed-in', !!acc);
    body.classList.toggle('role-main-admin', !!(acc && acc.isAdmin));
    body.classList.toggle('role-club-admin', !!(acc && cid && isClubAdmin(cid)));
    body.classList.toggle('role-approver', !!(acc && cid && isApprover(cid)));
    body.classList.toggle('role-player', !!(acc && cid && playerFor(cid)));
  }

  function onChipClick(e) {
    var chip = e.target && e.target.closest ? e.target.closest('.js-account-chip') : null;
    if (!chip) return;
    e.preventDefault();
    if (isSignedIn()) openAccountMenu();
    else openConnect();
  }

  /**
   * Restrict a page. Hides `content` and shows a Connect prompt until the account qualifies;
   * reloads the page when it does.
   * opts: { role: 'admin' | 'clubAdmin' | 'approver' | 'connected', clubId?, content: Element|selector }
   * Resolves true when allowed.
   */
  function gatePage(opts) {
    var content = typeof opts.content === 'string' ? document.querySelector(opts.content) : opts.content;
    var clubId = opts.clubId || currentClubId();
    function allowed() {
      if (opts.role === 'connected') return isSignedIn();
      if (opts.role === 'admin') return isAdmin();
      if (opts.role === 'approver') return isApprover(clubId);
      return isClubAdmin(clubId);
    }
    return ready().then(function () {
      if (allowed()) return true;
      if (content) content.hidden = true;
      document.body.classList.add('account-gated');
      var box = document.createElement('section');
      box.className = 'account-gate card';
      var who = opts.role === 'admin' ? 'the main admin'
        : opts.role === 'connected' ? 'connected players'
        : opts.role === 'approver' ? 'this club\'s approvers and club admins'
        : 'this club\'s club admins';
      box.innerHTML =
        '<h2>Connect to continue</h2>' +
        '<p>This page is only for ' + who + '.' +
        (isSignedIn() ? ' You are connected as <strong>' + esc(account().handle) + '</strong>, which does not have access.' : '') +
        '</p><p><button type="button" class="btn btn--primary js-account-chip">' + (isSignedIn() ? esc(account().handle) : 'Connect') + '</button></p>';
      if (content && content.parentNode) content.parentNode.insertBefore(box, content);
      else document.body.appendChild(box);
      global.addEventListener(EVENT_NAME, function () {
        if (allowed()) global.location.reload();
      });
      return false;
    });
  }

  function init() {
    refreshChrome();
    document.addEventListener('click', onChipClick);
    ready().then(openCodeFromLink);
  }

  global.AccountSession = {
    EVENT_NAME: EVENT_NAME,
    CLUB_ADMIN_LINKS: CLUB_ADMIN_LINKS,
    token: token,
    account: account,
    isSignedIn: isSignedIn,
    isAdmin: isAdmin,
    membership: membership,
    roleIn: roleIn,
    roleLabel: roleLabel,
    isClubAdmin: isClubAdmin,
    isApprover: isApprover,
    playerFor: playerFor,
    ready: ready,
    refresh: refresh,
    expire: expire,
    signOut: signOut,
    gatePage: gatePage,
    openConnect: openConnect,
    openRegister: openRegister,
    openAccountMenu: openAccountMenu,
    /** Shared modal card for page modules: { title, body, submitLabel, onSubmit(form) -> Promise }. */
    openDialog: openDialog,
    closeDialog: closeDialog,
    showDialogError: showError,
    field: field,
    escapeHtml: esc
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : this);
