/**
 * CodeDialog: show a freshly made invite or reset code once, with copy buttons.
 * CodeDialog.show({ title, intro (html), code, expiresAt, link (optional club or site link) })
 */
var CodeDialog = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;

  function when(iso) {
    var d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function copy(text, btn) {
    var tell = function (msg) { BriefMessage.show(msg, btn, { durationMs: 1200 }); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { tell('Copied'); }, function () { tell('Select it and copy'); });
    } else {
      tell('Select it and copy');
    }
  }

  function show(opts) {
    var form = AccountSession.openDialog({
      title: opts.title,
      body: '<p>' + opts.intro + '</p>' +
        '<div class="code-box" data-help="accounts.code">' + esc(opts.code) + '</div>' +
        '<div class="copy-row"><button type="button" class="btn btn--small js-copy-code">Copy code</button></div>' +
        (opts.link ? '<p class="small">Link:</p><div class="copy-row"><input class="field__input" readonly value="' + esc(opts.link) + '"><button type="button" class="btn btn--small js-copy-link">Copy link</button></div>' : '') +
        '<p class="muted small">Works once, until ' + esc(when(opts.expiresAt)) + '. It is shown only now: if it is lost, make a new one.</p>',
      cancelLabel: 'Done'
    });
    form.querySelector('.js-copy-code').addEventListener('click', function (ev) { copy(opts.code, ev.currentTarget); });
    var cl = form.querySelector('.js-copy-link');
    if (cl) cl.addEventListener('click', function (ev) { copy(opts.link, ev.currentTarget); });
    return form;
  }

  return { show: show };
})();
