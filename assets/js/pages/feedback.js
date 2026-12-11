/**
 * feedback.html: the Reports page (docs/plans/feedback-reports.md). Bugs and ideas sent with the
 * report button (components/feedback-report.js). A reporter sees their own reports with their
 * status and the reviewer's note; the main admin sees every report, sets its status and note,
 * and can edit or delete it. A reporter can edit (kind and text) or delete their own report while it
 * is still New.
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
  var PENS = [
    { color: '#facc15', name: 'yellow' },
    { color: '#e11d48', name: 'red' }
  ];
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

  /** A small pen button that opens the mark view drawing in its colour. */
  function penButton(pen) {
    return '<button type="button" class="feedback-pen js-fb-mark" data-color="' + pen.color + '" aria-label="Draw on it in ' + pen.name + '" title="Draw in ' + pen.name + '" data-help="feedback.markSent">' +
      '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19z" fill="' + pen.color + '" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg></button>';
  }

  /**
   * The pictures, for whoever may change the report: each stored one with the pens (shown marked once
   * drawn on), the ones added in this dialog with the pens and Remove, and Attach while there is room.
   */
  function picturesHtml(r, marked, added) {
    var max = FeedbackReport.maxImages || 3;
    var html = r.images.map(function (im, i) {
      if (!im.url) return '<span class="muted">Picture ' + (i + 1) + ' is missing</span>';
      var img = '<img src="' + esc(marked[i] || im.url) + '" alt="Picture ' + (i + 1) + '">';
      return '<figure class="feedback-detail__pic' + (marked[i] ? ' is-marked' : '') + '" data-pic="s' + i + '">' +
        (marked[i] ? '<a>' + img + '</a>' : '<a href="' + esc(im.url) + '" target="_blank" rel="noopener">' + img + '</a>') +
        '<figcaption class="feedback-detail__pens">' + PENS.map(penButton).join('') + '</figcaption></figure>';
    }).join('') + added.map(function (u, i) {
      return '<figure class="feedback-detail__pic is-new" data-pic="a' + i + '"><a><img src="' + esc(u) + '" alt="Added picture ' + (i + 1) + '"></a>' +
        '<figcaption class="feedback-detail__pens">' + PENS.map(penButton).join('') +
        '<button type="button" class="feedback-pen js-fb-remove" aria-label="Remove this picture" title="Remove">' +
        '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>' +
        '</figcaption></figure>';
    }).join('');
    if (r.images.length + added.length < max) {
      html += '<p class="feedback-detail__attach"><button type="button" class="btn btn--small js-fb-attach" data-help="feedback.attach">Attach a picture</button></p>';
    }
    return html;
  }

  /** The kind switch and description, editable, for whoever may change the report. */
  function editHtml(r) {
    function kind(value, label) {
      return '<label><input type="radio" name="editKind" value="' + value + '"' + (r.kind === value ? ' checked' : '') + '> ' + label + '</label>';
    }
    return '<div class="feedback-detail__edit" data-help="feedback.edit">' +
      '<div class="feedback-detail__kind" role="radiogroup" aria-label="Kind">' + kind('bug', 'Bug') + kind('idea', 'Idea') + '</div>' +
      '<label class="field"><span class="field__label">Description</span><textarea class="field__input" name="editDescription" rows="6" maxlength="5000">' + esc(r.description) + '</textarea></label>' +
      '</div>';
  }

  function openReport(id, anchor) {
    WorkingIndicator.withWorking(ApiClient.post('getFeedback', { id: id }), 'Opening…').then(function (res) {
      showReport(res.report, anchor);
    }).catch(function (err) { fail(err, anchor); });
  }

  /** Reporter while New, or the reviewer: the same rule as deleteFeedback and editFeedback. */
  function mayChange(r) {
    return canReview || (r.status === 'new' && !!myId() && r.reporterHandle === (AccountSession.account() || {}).handle);
  }

  function showReport(r, anchor) {
    var url = safeUrl(r.url);
    var canChange = mayChange(r);
    var canMark = canChange && !!(window.FeedbackReport && FeedbackReport.markPicture);
    var marked = {};   // stored picture index -> marked JPEG data URL, sent on Save
    var added = [];    // pictures added in this dialog (JPEG data URLs), sent on Save
    var body =
      (canChange ? editHtml(r) : '<div class="feedback-detail__desc">' + esc(r.description) + '</div>') +
      (canMark
        ? '<div class="feedback-detail__images" data-help="feedback.images">' + picturesHtml(r, marked, added) + '</div>' +
          '<input type="file" accept="image/*" hidden class="js-fb-file">'
        : r.images && r.images.length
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
      submitLabel: canChange ? 'Save' : '',
      footer: canChange ? '<button type="button" class="btn btn--quiet btn--small js-fb-delete" data-help="feedback.delete">Delete this report</button>' : '',
      onSubmit: function (f) {
        var description = f.elements.editDescription.value.trim();
        if (!description) throw new Error('Describe the bug or idea');
        var checked = f.querySelector('input[name="editKind"]:checked');
        var kind = checked ? checked.value : r.kind;
        var images = Object.keys(marked).map(function (i) {
          return { index: Number(i), base64: marked[i], mimeType: 'image/jpeg' };
        });
        var addImages = added.map(function (u) { return { base64: u, mimeType: 'image/jpeg' }; });
        var work = Promise.resolve();
        if (kind !== r.kind || description !== r.description || images.length || addImages.length) {
          var edit = { id: r.id, kind: kind, description: description };
          if (images.length) edit.images = images;
          if (addImages.length) edit.addImages = addImages;
          work = ApiClient.post('editFeedback', edit);
        }
        if (canReview) {
          var data = {
            id: r.id,
            status: f.elements.status.value,
            reviewNote: f.elements.reviewNote.value,
            duplicateOf: f.elements.duplicateOf.value.trim()
          };
          work = work.then(function () { return ApiClient.post('setFeedbackStatus', data); });
        }
        return work.then(function () {
          AccountSession.closeDialog();
          brief('Saved', anchor);
          return load();
        });
      }
    });
    // The dialog focuses its first field; for a report that opens the phone keyboard over it.
    if (canChange) {
      setTimeout(function () {
        if (document.activeElement === form.elements.editDescription) form.elements.editDescription.blur();
      }, 0);
    }
    if (canReview) {
      form.elements.status.addEventListener('change', function () {
        form.querySelector('.js-dup').hidden = form.elements.status.value !== 'duplicate';
      });
    }
    if (canMark) {
      var pics = form.querySelector('.feedback-detail__images');
      var fileInput = form.querySelector('.js-fb-file');
      var redraw = function () { pics.innerHTML = picturesHtml(r, marked, added); };
      pics.addEventListener('click', function (ev) {
        var btn = ev.target.closest('.js-fb-mark, .js-fb-remove, .js-fb-attach');
        if (!btn) return;
        if (btn.classList.contains('js-fb-attach')) { fileInput.click(); return; }
        var key = btn.closest('[data-pic]').getAttribute('data-pic');
        var i = Number(key.slice(1));
        var stored = key.charAt(0) === 's';
        if (btn.classList.contains('js-fb-remove')) { added.splice(i, 1); redraw(); return; }
        var src = stored ? (marked[i] || r.images[i].url) : added[i];
        FeedbackReport.markPicture(src, { color: btn.getAttribute('data-color') }).then(function (dataUrl) {
          if (!dataUrl) return;
          if (stored) marked[i] = dataUrl;
          else added[i] = dataUrl;
          redraw();
        }).catch(function (err) { fail(err, btn); });
      });
      fileInput.addEventListener('change', function () {
        var file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        if (!file) return;
        WorkingIndicator.withWorking(FeedbackReport.compressPicture(file), 'Preparing the picture…').then(function (dataUrl) {
          added.push(dataUrl);
          redraw();
        }).catch(function (err) { fail(err, pics); });
      });
    }
    var del = form.querySelector('.js-fb-delete');
    if (del) del.addEventListener('click', function () { deleteReport(r, anchor); });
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
