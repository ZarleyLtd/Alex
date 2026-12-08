/**
 * feedback.html: the Reports page (docs/plans/feedback-reports.md). Bugs and ideas sent with the
 * report button (components/feedback-report.js). A reporter sees their own reports with their
 * status and the reviewer's note; the main admin sees every report, sets its status and note,
 * and can delete it. A reporter can delete their own report while it is still New.
 */
var FeedbackPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var STATUSES = [
    { key: 'new', label: 'New' },
    { key: 'planned', label: 'Planned' },
    { key: 'done', label: 'Done' },
    { key: 'declined', label: 'Declined' },
    { key: 'duplicate', label: 'Duplicate' }
  ];
  var ROLES = { 'main-admin': 'main admin', 'club-admin': 'club admin', approver: 'approver', player: 'player' };
  var reports = [];
  var nextBefore = null;
  var canReview = false;

  function brief(text, anchor) {
    BriefMessage.show(text, anchor || document.body, { durationMs: 1400 });
  }

  function fail(err, anchor) {
    BriefMessage.show(err.message || String(err), anchor || document.body, { durationMs: 2600 });
  }

  function statusLabel(key) {
    for (var i = 0; i < STATUSES.length; i++) if (STATUSES[i].key === key) return STATUSES[i].label;
    return key;
  }

  function statusBadge(key) {
    return '<span class="badge feedback-status feedback-status--' + esc(key) + '">' + esc(statusLabel(key)) + '</span>';
  }

  function kindBadge(kind) {
    return '<span class="badge feedback-kind feedback-kind--' + esc(kind) + '">' + (kind === 'idea' ? 'Idea' : 'Bug') + '</span>';
  }

  function firstLine(text) {
    var line = String(text || '').split('\n')[0].trim();
    return line.length > 140 ? line.slice(0, 137) + '…' : line;
  }

  function safeUrl(url) {
    return /^https?:\/\//i.test(String(url || '')) ? String(url) : '';
  }

  function myId() {
    var a = AccountSession.account();
    return a ? String(a.id) : '';
  }

  /* ---------- list ---------- */

  function row(r) {
    var meta = [r.page || 'no page', r.clubName || 'no club', Formatters.formatDateTime(r.createdAt)];
    if (canReview) meta.push('by ' + r.reporterHandle);
    if (r.imageCount) meta.push(r.imageCount + (r.imageCount === 1 ? ' picture' : ' pictures'));
    return '<li class="admin-row feedback-row" data-id="' + esc(r.id) + '"><div class="admin-row__main">' +
      kindBadge(r.kind) + ' ' + statusBadge(r.status) +
      '<span class="admin-row__name feedback-row__title">' + esc(firstLine(r.description)) + '</span>' +
      '<span class="admin-row__meta">' + esc(meta.join(' · ')) + '</span>' +
      (r.reviewNote ? '<span class="admin-row__meta feedback-row__note">Note: ' + esc(r.reviewNote) + '</span>' : '') +
      '</div><div class="admin-row__actions">' +
      '<button type="button" class="btn btn--small" data-act="open" data-help="feedback.open">Open</button>' +
      '</div></li>';
  }

  function render() {
    var list = document.getElementById('feedback-list');
    if (!reports.length) {
      list.innerHTML = '<p class="muted">No reports' + (statusFilter() ? ' with this status' : '') + ' yet.</p>';
    } else {
      list.innerHTML = '<ul class="admin-rows">' + reports.map(row).join('') + '</ul>';
    }
    document.getElementById('feedback-more').hidden = !nextBefore;
  }

  function renderFilter(counts) {
    var sel = document.getElementById('feedback-status');
    var current = sel.value || 'all';
    var total = 0;
    STATUSES.forEach(function (s) { total += counts[s.key] || 0; });
    sel.innerHTML = '<option value="all">All (' + total + ')</option>' + STATUSES.map(function (s) {
      return '<option value="' + s.key + '">' + s.label + ' (' + (counts[s.key] || 0) + ')</option>';
    }).join('');
    sel.value = current;
  }

  function statusFilter() {
    var v = document.getElementById('feedback-status').value;
    return v && v !== 'all' ? v : '';
  }

  function load(more) {
    var data = { status: statusFilter() || 'all' };
    if (more && nextBefore) data.before = nextBefore;
    return ApiClient.post('listFeedback', data).then(function (res) {
      canReview = !!res.canReview;
      reports = more ? reports.concat(res.reports) : res.reports;
      nextBefore = res.nextBefore;
      renderFilter(res.counts || {});
      document.getElementById('feedback-intro').textContent = canReview
        ? 'Every report, newest first. Open one to read it, see its pictures and what was captured, and set its status.'
        : 'Your reports, newest first, and what has happened to them.';
      render();
    }).catch(function (err) {
      document.getElementById('feedback-list').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
    });
  }

  /* ---------- one report ---------- */

  function factsHtml(r) {
    var c = r.context || {};
    var rows = [
      ['Sent', Formatters.formatDateTime(r.createdAt)],
      ['By', r.reporterHandle + ' (' + (ROLES[r.reporterRole] || r.reporterRole) + ')'],
      ['Club', r.clubName || (c.requestedClubId ? c.requestedClubId + ' (not found)' : 'none')],
      ['Page', (r.page || 'none') + (c.title ? ' · ' + c.title : '')],
      ['Address', r.url || ''],
      ['Version', r.appVersion || 'unknown'],
      ['Screen', (c.viewport || '?') + ' at ' + (c.devicePixelRatio || 1) + 'x, scrolled ' + (c.scroll || '0,0') + (c.installedApp ? ', installed app' : '')],
      ['Device', c.userAgent || ''],
      ['Dialogs', (c.dialogs || []).map(function (d) { return d.title || '(untitled)'; }).join(', ') || 'none']
    ];
    var html = '<dl class="feedback-dialog__facts">' + rows.map(function (x) {
      return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>';
    }).join('') + '</dl>';
    if (c.fields && c.fields.length) {
      html += '<h3 class="feedback-detail__sub">What was filled in</h3><table class="feedback-detail__fields"><tbody>' +
        c.fields.map(function (f) {
          return '<tr><th>' + esc(f.label) + '<small>' + esc(f.where) + '</small></th><td>' + esc(f.value) + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    if (c.page) html += '<h3 class="feedback-detail__sub">Page details</h3><pre class="feedback-detail__pre">' + esc(JSON.stringify(c.page, null, 2)) + '</pre>';
    if (r.pageText) html += '<h3 class="feedback-detail__sub">Text on the page</h3><pre class="feedback-detail__pre">' + esc(r.pageText) + '</pre>';
    return html;
  }

  function reviewHtml(r) {
    return '<div class="feedback-detail__review" data-help="feedback.review">' +
      '<h3 class="feedback-detail__sub">Review</h3>' +
      '<label class="field"><span class="field__label">Status</span><select class="field__input" name="status" data-help="feedback.status">' +
      STATUSES.map(function (s) {
        return '<option value="' + s.key + '"' + (s.key === r.status ? ' selected' : '') + '>' + s.label + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span class="field__label">Reply to the reporter</span><textarea class="field__input" name="reviewNote" rows="3" maxlength="2000" data-help="feedback.reviewNote">' + esc(r.reviewNote || '') + '</textarea></label>' +
      '<p class="account-dialog__hint">They see this on their Reports page.</p>' +
      '<p class="feedback-detail__planref" data-help="feedback.planRef"><strong>Plan item or fix:</strong> ' +
      (r.planRef ? '<code>' + esc(r.planRef) + '</code>' : '<span class="muted">not planned yet</span>') +
      ' <span class="muted">(filled in by the review)</span></p>' +
      '<label class="field js-dup"' + (r.status === 'duplicate' ? '' : ' hidden') + '><span class="field__label">Duplicate of (report ID)</span><input class="field__input" name="duplicateOf" value="' + esc(r.duplicateOf || '') + '" data-help="feedback.duplicateOf"></label>' +
      '</div>';
  }

  function openReport(id, anchor) {
    WorkingIndicator.withWorking(ApiClient.post('getFeedback', { id: id }), 'Opening…').then(function (res) {
      var r = res.report;
      var url = safeUrl(r.url);
      var mayDelete = canReview || (r.status === 'new' && myId() && r.reporterHandle === (AccountSession.account() || {}).handle);
      var body =
        '<div class="feedback-detail__desc">' + esc(r.description) + '</div>' +
        (r.images && r.images.length
          ? '<div class="feedback-detail__images" data-help="feedback.images">' + r.images.map(function (im, i) {
            return im.url
              ? '<a href="' + esc(im.url) + '" target="_blank" rel="noopener"><img src="' + esc(im.url) + '" alt="Picture ' + (i + 1) + '"></a>'
              : '<span class="muted">Picture ' + (i + 1) + ' is missing</span>';
          }).join('') + '</div>'
          : '') +
        (url ? '<p><a href="' + esc(url) + '" data-keep-href data-help="feedback.openPage">Open this page</a></p>' : '') +
        (!canReview && r.reviewNote ? '<p class="notice"><strong>Note:</strong> ' + esc(r.reviewNote) + '</p>' : '') +
        (canReview ? reviewHtml(r) : '') +
        '<details class="feedback-detail__more" data-help="feedback.captured"><summary>What was captured</summary>' + factsHtml(r) + '</details>';
      var form = AccountSession.openDialog({
        title: (r.kind === 'idea' ? 'Idea' : 'Bug') + ' · ' + Formatters.formatDate(r.createdAt),
        headerAside: statusBadge(r.status),
        className: 'account-dialog__card--wide',
        body: body,
        submitLabel: canReview ? 'Save' : '',
        footer: mayDelete ? '<button type="button" class="btn btn--quiet btn--small js-fb-delete" data-help="feedback.delete">Delete this report</button>' : '',
        onSubmit: function (f) {
          var data = {
            id: r.id,
            status: f.elements.status.value,
            reviewNote: f.elements.reviewNote.value,
            duplicateOf: f.elements.duplicateOf.value.trim()
          };
          return ApiClient.post('setFeedbackStatus', data).then(function () {
            AccountSession.closeDialog();
            brief('Saved', anchor);
            return load();
          });
        }
      });
      if (canReview) {
        form.elements.status.addEventListener('change', function () {
          form.querySelector('.js-dup').hidden = form.elements.status.value !== 'duplicate';
        });
      }
      var del = form.querySelector('.js-fb-delete');
      if (del) del.addEventListener('click', function () { deleteReport(r, anchor); });
    }).catch(function (err) { fail(err, anchor); });
  }

  function deleteReport(r, anchor) {
    ConfirmDialog.show({
      title: 'Delete this report?',
      message: 'The report and its pictures are deleted for good.',
      confirmLabel: 'Delete',
      danger: true
    }).then(function (yes) {
      if (!yes) return;
      WorkingIndicator.withWorking(ApiClient.post('deleteFeedback', { id: r.id }), 'Deleting…')
        .then(function () {
          AccountSession.closeDialog();
          brief('Deleted', anchor);
          return load();
        })
        .catch(function (err) { fail(err, anchor); });
    });
  }

  function onListClick(ev) {
    var li = ev.target.closest('.feedback-row');
    if (!li) return;
    openReport(li.getAttribute('data-id'), li.querySelector('[data-act="open"]') || li);
  }

  function init() {
    AccountSession.gatePage({ role: 'connected', content: '#feedback-root' }).then(function (ok) {
      if (!ok) return;
      document.getElementById('feedback-list').addEventListener('click', onListClick);
      document.getElementById('feedback-status').addEventListener('change', function () { load(); });
      document.getElementById('feedback-more').addEventListener('click', function () { load(true); });
      return load();
    });
  }

  return { init: init };
})();
