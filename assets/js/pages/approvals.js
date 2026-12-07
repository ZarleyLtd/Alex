/**
 * approvals.html (approvers and club admins): results players have posted that are waiting for
 * approval, across the club's competitions. Approve as posted, or open to check the photo and
 * breaks, correct the score (saving approves it) or clear it.
 */
var ApprovalsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var comps = {};
  var pending = [];

  function postedText(f) {
    if (!f.resultPostedAt) return '';
    var d = new Date(f.resultPostedAt);
    if (isNaN(d.getTime())) return '';
    return 'posted ' + d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) +
      (f.resultEnteredBy ? ' by ' + f.resultEnteredBy : '');
  }

  function render() {
    var box = document.getElementById('approvals-body');
    document.getElementById('approvals-count').textContent = pending.length
      ? pending.length + ' result' + (pending.length === 1 ? '' : 's') + ' waiting.'
      : '';
    if (!pending.length) {
      box.innerHTML = '<p class="muted">Nothing waiting. Results players post will appear here.</p>';
      return;
    }
    box.innerHTML = '<ul class="fx-list approvals">' + pending.map(function (f) {
      var comp = comps[f.compId];
      var type = comp ? comp.competitionType : '';
      var meta = [esc(f.compName), esc(League.matchTitle(f, type))];
      if (f.matchDate) meta.push(esc(Formatters.formatDate(f.matchDate)));
      var posted = postedText(f);
      return '<li class="fx fx--played fx--pending" data-fixture="' + esc(f.fixtureId) + '">' +
        '<span class="fx__a' + (f.scoreA > f.scoreB ? ' is-winner' : '') + '">' + esc(f.playerAName) + '</span>' +
        '<span class="fx__score"><b>' + f.scoreA + '</b><span aria-hidden="true">&ndash;</span><b>' + f.scoreB + '</b></span>' +
        '<span class="fx__b' + (f.scoreB > f.scoreA ? ' is-winner' : '') + '">' + esc(f.playerBName) + '</span>' +
        '<span class="fx__info"><span class="fx__meta">' + meta.join(' · ') + '</span>' +
        (posted ? '<span class="fx__meta">' + esc(posted) + '</span>' : '') +
        '<span class="fx__meta">' + (f.hasSlip ? 'Photo attached' : 'No photo') + (f.breakCount ? ' · ' + f.breakCount + ' break' + (f.breakCount === 1 ? '' : 's') : '') + '</span></span>' +
        '<span class="fx__actions">' +
        '<button type="button" class="btn btn--small btn--primary" data-act="approve" data-help="approvals.approve">Approve</button>' +
        '<button type="button" class="btn btn--small" data-act="open" data-help="approvals.open">Check</button>' +
        '</span></li>';
    }).join('') + '</ul>';
  }

  function load() {
    return Promise.all([
      ApiClient.post('listPendingResults', {}),
      ApiClient.get('getCompetitions')
    ]).then(function (r) {
      pending = r[0].fixtures || [];
      comps = {};
      (r[1].competitions || []).forEach(function (c) { comps[c.compId] = c; });
      render();
    }).catch(function (err) {
      document.getElementById('approvals-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
    });
  }

  function onClick(ev) {
    var btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    var id = btn.closest('[data-fixture]').getAttribute('data-fixture');
    var f = pending.filter(function (x) { return x.fixtureId === id; })[0];
    if (!f) return;
    if (btn.getAttribute('data-act') === 'approve') {
      btn.disabled = true;
      WorkingIndicator.withWorking(ApiClient.post('approveFixtureResult', { fixtureId: id }), 'Approving…')
        .then(function () { BriefMessage.show('Approved', btn, { durationMs: 1000 }); return load(); })
        .catch(function (err) { btn.disabled = false; BriefMessage.show(err.message, btn, { durationMs: 2400 }); });
      return;
    }
    var comp = comps[f.compId] || { competitionType: f.stage === 'knockout' ? 'knockout' : 'league', gameType: 'snooker', bestOf: f.bestOf };
    ResultDialog.open({ fixture: f, competition: comp, club: club, onSaved: load });
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      return AccountSession.gatePage({ role: 'approver', content: '#page-content' }).then(function (ok) {
        if (!ok) return;
        document.getElementById('approvals-body').addEventListener('click', onClick);
        if (!club.playerResults) {
          document.getElementById('approvals-note').hidden = false;
        }
        return load();
      });
    });
  }

  return { init: init };
})();
