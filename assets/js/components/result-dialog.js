/**
 * ResultDialog: enter, change, clear or approve one fixture's result.
 * ResultDialog.open({ fixture, competition, club, onSaved })
 * Approvers' and club admins' results count at once; a player's waits for approval.
 */
var ResultDialog = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;

  function numberField(name, label, value, max) {
    return '<label class="field result-dialog__side"><span class="field__label">' + esc(label) + '</span>' +
      '<input class="field__input result-dialog__score" name="' + name + '" type="number" inputmode="numeric" min="0" max="' + max + '" step="1"' +
      ' value="' + (value === null || value === undefined ? '' : esc(value)) + '" data-help="result.score"></label>';
  }

  function readScores(form, f, comp) {
    var a = form.elements.scoreA.value.trim();
    var b = form.elements.scoreB.value.trim();
    if (a === '' && b === '') return { scoreA: '', scoreB: '' };
    if (a === '' || b === '') throw new Error('Enter both scores, or neither.');
    var sa = Number(a);
    var sb = Number(b);
    if (!Number.isInteger(sa) || !Number.isInteger(sb) || sa < 0 || sb < 0) throw new Error('Scores are whole numbers, 0 or more.');
    var bestOf = f.bestOf || comp.bestOf;
    if (sa + sb > bestOf) {
      throw new Error('That is ' + (sa + sb) + ' ' + Formatters.frameWord(comp.gameType, true) + ', more than the best of ' + bestOf + '.');
    }
    if (League.isBracket(comp) && sa === sb) throw new Error('A knockout match needs a winner.');
    return { scoreA: sa, scoreB: sb };
  }

  function open(opts) {
    var f = opts.fixture;
    var comp = opts.competition;
    var club = opts.club;
    var privileged = AccountSession.isApprover(club.clubId);
    var played = League.hasResult(f);
    var bestOf = f.bestOf || comp.bestOf;
    var pending = played && !f.resultApproved;

    var notes = [];
    notes.push(League.bestOfText(bestOf, comp.gameType) + '.');
    if (!privileged) {
      notes.push('Your result goes to the club\'s approvers before it counts.' +
        (club.resultWindowHours ? ' You and your opponent can change it for ' + club.resultWindowHours + ' hours after it is first posted.' : ''));
    }
    if (pending) notes.push('This result is waiting for approval' + (privileged ? ': saving it approves it.' : '.'));

    var body =
      '<p class="account-dialog__hint">' + esc(notes.join(' ')) + '</p>' +
      '<div class="result-dialog__scores">' +
      numberField('scoreA', f.playerAName, f.scoreA, bestOf) +
      '<span class="result-dialog__v" aria-hidden="true">v</span>' +
      numberField('scoreB', f.playerBName, f.scoreB, bestOf) +
      '</div>' +
      '<label class="field"><span class="field__label">Date played</span>' +
      '<input class="field__input" name="matchDate" type="date" value="' + esc(f.matchDate || (played ? '' : new Date().toISOString().slice(0, 10))) + '" data-help="result.date"></label>';

    var extra = '';
    if (pending && privileged) extra += '<button type="button" class="btn btn--small js-result-approve" data-help="result.approve">Approve as it is</button> ';
    if (played) extra += '<button type="button" class="btn btn--small btn--quiet js-result-clear" data-help="result.clear">Clear result</button>';

    var form = AccountSession.openDialog({
      title: f.playerAName + ' v ' + f.playerBName,
      headerAside: esc(League.matchTitle(f, comp.competitionType)),
      body: body,
      submitLabel: privileged ? 'Save result' : 'Post result',
      footer: extra || '',
      onSubmit: function (fm) {
        var scores = readScores(fm, f, comp);
        if (scores.scoreA === '') throw new Error('Enter the score, or use Clear result.');
        return send(Object.assign({ fixtureId: f.fixtureId, matchDate: fm.elements.matchDate.value }, scores));
      }
    });

    function send(data) {
      return ApiClient.post('updateFixtureResult', data).then(function (res) {
        AccountSession.closeDialog();
        var cleared = data.scoreA === '';
        BriefMessage.show(cleared ? 'Result cleared' : (res.resultApproved ? 'Result saved' : 'Sent for approval'), document.body, { durationMs: 1400 });
        if (opts.onSaved) opts.onSaved(res);
      });
    }

    function run(btn, work) {
      btn.disabled = true;
      AccountSession.showDialogError('');
      WorkingIndicator.withWorking(work(), 'Saving…')
        .catch(function (err) { AccountSession.showDialogError(err.message); })
        .then(function () { btn.disabled = false; });
    }

    var clearBtn = form.querySelector('.js-result-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        ConfirmDialog.show({
          title: 'Clear this result?',
          message: 'The score is removed' + (f.hasSlip ? ', with its scorecard photo' : '') + ', and the match goes back to unplayed.',
          confirmLabel: 'Clear it',
          danger: true
        }).then(function (yes) {
          if (yes) run(clearBtn, function () { return send({ fixtureId: f.fixtureId, scoreA: '', scoreB: '' }); });
        });
      });
    }
    var approveBtn = form.querySelector('.js-result-approve');
    if (approveBtn) {
      approveBtn.addEventListener('click', function () {
        run(approveBtn, function () {
          return ApiClient.post('approveFixtureResult', { fixtureId: f.fixtureId }).then(function (res) {
            AccountSession.closeDialog();
            BriefMessage.show('Approved', document.body, { durationMs: 1400 });
            if (opts.onSaved) opts.onSaved(res);
          });
        });
      });
    }
    return form;
  }

  return { open: open };
})();
