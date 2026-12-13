/**
 * CodeDialog: show a freshly made invite or reset code once, with a Share button that sends one
 * message holding everything the other person needs (the link, the code and what to do), and a
 * Copy code button. Where the phone has no share sheet, Share copies the message instead.
 *
 * CodeDialog.show({ title, intro (html), code, expiresAt, link?, message? (text to share), shareLabel? })
 * CodeDialog.inviteLink(baseUrl, code) -> the link with ?invite=<code>, which opens Register
 *   (or Join another club, when connected) with the code filled in.
 * CodeDialog.inviteMessage({ what, link, code, expiresAt }) -> the text to send with an invite.
 * CodeDialog.resetLink(baseUrl, code, handle) -> the link with ?reset=<code>&handle=<nickname>, which
 *   opens Reset password with both filled in.
 * CodeDialog.resetMessage({ handle, link, code, expiresAt }) -> the text to send with a reset code.
 */
var CodeDialog = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;

  function tell(msg, anchor) {
    BriefMessage.show(msg, anchor, { durationMs: 1400 });
  }

  function copy(text, btn, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { tell(done || 'Copied', btn); }, function () { tell('Select it and copy', btn); });
    } else {
      tell('Select it and copy', btn);
    }
  }

  function canShare() {
    return !!(navigator.share && window.isSecureContext !== false);
  }

  function share(text, btn) {
    if (!canShare()) return copy(text, btn, 'Message copied');
    navigator.share({ text: text }).catch(function (err) {
      if (err && err.name === 'AbortError') return;   // closed the share sheet
      copy(text, btn, 'Message copied');
    });
  }

  function inviteLink(baseUrl, code) {
    var url = new URL(baseUrl, window.location.href);
    url.searchParams.set('invite', code);
    return url.href;
  }

  function resetLink(baseUrl, code, handle) {
    var url = new URL(baseUrl, window.location.href);
    url.searchParams.set('reset', code);
    url.searchParams.set('handle', handle);
    return url.href;
  }

  /** what: e.g. "join Crossguns Pool Club as a club admin". */
  function inviteMessage(o) {
    return 'You\'re invited to ' + o.what + ' on Alex, the snooker and pool app.\n\n' +
      '1. Open this link: ' + o.link + '\n' +
      '2. Choose a nickname and a password, then tap Register.\n\n' +
      'If the invite code isn\'t filled in for you, tap Connect, then "Register with an invite code", and enter: ' + o.code + '\n\n' +
      'Already have an Alex account? Connect first, then open the link again and tap Join.\n\n' +
      'The code works once, until ' + Formatters.formatDateTime(o.expiresAt) + '.';
  }

  function resetMessage(o) {
    return 'Here is how to choose a new password for your Alex account, ' + o.handle + '.\n\n' +
      '1. Open this link: ' + o.link + '\n' +
      '2. Choose a new password, then tap Reset.\n\n' +
      'If your nickname and the reset code aren\'t filled in for you, tap Connect, then "Forgot password?", and enter your nickname (' + o.handle + '), this code and a new password: ' + o.code + '\n\n' +
      'The code works once, until ' + Formatters.formatDateTime(o.expiresAt) + '.';
  }

  function show(opts) {
    var shareLabel = canShare() ? (opts.shareLabel || 'Share invite') : 'Copy message';
    var form = AccountSession.openDialog({
      title: opts.title,
      body: '<p>' + opts.intro + '</p>' +
        '<div class="code-box" data-help="accounts.code">' + esc(opts.code) + '</div>' +
        '<div class="copy-row">' +
        (opts.message ? '<button type="button" class="btn btn--small btn--primary js-share" data-help="accounts.share">' + esc(shareLabel) + '</button>' : '') +
        '<button type="button" class="btn btn--small js-copy-code">Copy code</button></div>' +
        (opts.link ? '<p class="small">Link (fills in the code):</p><div class="copy-row"><input class="field__input" readonly value="' + esc(opts.link) + '" aria-label="Link"><button type="button" class="btn btn--small js-copy-link">Copy link</button></div>' : '') +
        '<p class="muted small">Works once, until ' + esc(Formatters.formatDateTime(opts.expiresAt)) + '. It is shown only now: if it is lost, make a new one.</p>',
      cancelLabel: 'Done'
    });
    form.querySelector('.js-copy-code').addEventListener('click', function (ev) { copy(opts.code, ev.currentTarget); });
    var sh = form.querySelector('.js-share');
    if (sh) sh.addEventListener('click', function (ev) { share(opts.message, ev.currentTarget); });
    var cl = form.querySelector('.js-copy-link');
    if (cl) cl.addEventListener('click', function (ev) { copy(opts.link, ev.currentTarget); });
    return form;
  }

  return { show: show, inviteLink: inviteLink, inviteMessage: inviteMessage, resetLink: resetLink, resetMessage: resetMessage };
})();
