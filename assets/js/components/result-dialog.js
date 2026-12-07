/**
 * ResultDialog: enter, change, clear or approve one fixture's result, with its scorecard photo
 * and (snooker) its breaks.
 * ResultDialog.open({ fixture, competition, club, onSaved })
 * Approvers' and club admins' results count at once; a player's waits for approval. The photo
 * and breaks are saved as soon as they are added, apart from the score; onSaved runs when the
 * score is saved, or when the dialog closes after a photo or break changed.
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
    var snooker = comp.gameType === 'snooker';
    var saved = false;     // the score was saved (onSaved already ran)
    var changed = false;   // a photo or break changed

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
      '<input class="field__input" name="matchDate" type="date" value="' + esc(f.matchDate || (played ? '' : new Date().toISOString().slice(0, 10))) + '" data-help="result.date"></label>' +
      (snooker
        ? '<section class="result-extra" data-help="result.breaks"><h3 class="result-extra__title">Breaks</h3>' +
          '<ul class="result-breaks js-breaks"><li class="muted small">Loading&hellip;</li></ul>' +
          '<div class="result-breaks__add">' +
          '<label><span class="visually-hidden">Player</span><select class="field__input js-break-player" data-help="result.breakPlayer">' +
          '<option value="' + esc(f.playerAId) + '">' + esc(f.playerAName) + '</option>' +
          '<option value="' + esc(f.playerBId) + '">' + esc(f.playerBName) + '</option></select></label>' +
          '<label><span class="visually-hidden">Break</span><input class="field__input js-break-value" type="number" inputmode="numeric" min="1" max="155" step="1" placeholder="Break" data-help="result.breakValue"></label>' +
          '<button type="button" class="btn btn--small js-break-add" data-help="result.breakAdd">Add break</button>' +
          '</div></section>'
        : '') +
      '<section class="result-extra" data-help="result.photo"><h3 class="result-extra__title">Scorecard photo</h3>' +
      '<div class="result-photo js-photo"><p class="muted small js-photo-none">' + (f.hasSlip ? 'Loading&hellip;' : 'No photo yet.') + '</p></div>' +
      '<div class="btn-row">' +
      '<label class="btn btn--small" data-help="result.photoAdd"><span class="js-photo-label">' + (f.hasSlip ? 'Replace photo' : 'Add photo') + '</span>' +
      '<input type="file" accept="image/*" class="visually-hidden js-photo-file"></label>' +
      '<button type="button" class="btn btn--small btn--quiet js-photo-remove" data-help="result.photoRemove"' + (f.hasSlip ? '' : ' hidden') + '>Remove photo</button>' +
      '</div></section>';

    var extra = '';
    if (pending && privileged) extra += '<button type="button" class="btn btn--small js-result-approve" data-help="result.approve">Approve as it is</button> ';
    if (played) extra += '<button type="button" class="btn btn--small btn--quiet js-result-clear" data-help="result.clear">Clear result</button>';

    var form = AccountSession.openDialog({
      title: f.playerAName + ' v ' + f.playerBName,
      headerAside: esc(League.matchTitle(f, comp.competitionType)),
      className: 'account-dialog__card--result',
      body: body,
      submitLabel: privileged ? 'Save result' : 'Post result',
      footer: extra || '',
      onSubmit: function (fm) {
        var scores = readScores(fm, f, comp);
        if (scores.scoreA === '') throw new Error('Enter the score, or use Clear result.');
        return send(Object.assign({ fixtureId: f.fixtureId, matchDate: fm.elements.matchDate.value }, scores));
      },
      onClose: function () {
        if (!saved && changed && opts.onSaved) opts.onSaved({});
      }
    });

    function done(res, message) {
      saved = true;
      AccountSession.closeDialog();
      BriefMessage.show(message, document.body, { durationMs: 1400 });
      if (opts.onSaved) opts.onSaved(res);
    }

    function send(data) {
      return ApiClient.post('updateFixtureResult', data).then(function (res) {
        var cleared = data.scoreA === '';
        done(res, cleared ? 'Result cleared' : (res.resultApproved ? 'Result saved' : 'Sent for approval'));
      });
    }

    function run(btn, work, label) {
      btn.disabled = true;
      AccountSession.showDialogError('');
      return WorkingIndicator.withWorking(Promise.resolve().then(work), label || 'Saving…')
        .catch(function (err) { AccountSession.showDialogError(err.message); })
        .then(function () { btn.disabled = false; });
    }

    /* ---------- breaks ---------- */

    function nameOf(playerId) {
      return playerId === f.playerAId ? f.playerAName : playerId === f.playerBId ? f.playerBName : '';
    }

    function renderBreaks(list) {
      var ul = form.querySelector('.js-breaks');
      if (!ul) return;
      ul.innerHTML = list.length
        ? list.map(function (b) {
          return '<li data-break="' + esc(b.breakId) + '"><span class="result-breaks__value">' + esc(b.value) + '</span> ' + esc(nameOf(b.playerId)) +
            ' <button type="button" class="btn btn--small btn--quiet js-break-delete" aria-label="Remove break of ' + esc(b.value) + '" data-help="result.breakDelete">Remove</button></li>';
        }).join('')
        : '<li class="muted small">No breaks recorded.</li>';
    }

    function loadBreaks() {
      return ApiClient.get('getBreaksForFixture', { fixtureId: f.fixtureId })
        .then(function (res) { renderBreaks(res.breaks || []); })
        .catch(function (err) { renderBreaks([]); AccountSession.showDialogError(err.message); });
    }

    if (snooker) {
      loadBreaks();
      form.querySelector('.js-break-add').addEventListener('click', function (ev) {
        var btn = ev.currentTarget;
        var input = form.querySelector('.js-break-value');
        var value = Number(input.value);
        if (!Number.isInteger(value) || value < 1 || value > 155) {
          AccountSession.showDialogError('A break is a whole number from 1 to 155.');
          return;
        }
        run(btn, function () {
          return ApiClient.post('upsertBreak', { fixtureId: f.fixtureId, playerId: form.querySelector('.js-break-player').value, value: value })
            .then(function () { changed = true; input.value = ''; return loadBreaks(); });
        });
      });
      // Enter in the break box adds the break instead of saving the result.
      form.querySelector('.js-break-value').addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); form.querySelector('.js-break-add').click(); }
      });
      form.querySelector('.js-breaks').addEventListener('click', function (ev) {
        var btn = ev.target.closest('.js-break-delete');
        if (!btn) return;
        var id = btn.closest('[data-break]').getAttribute('data-break');
        run(btn, function () {
          return ApiClient.post('deleteBreak', { breakId: id }).then(function () { changed = true; return loadBreaks(); });
        });
      });
    }

    /* ---------- scorecard photo ---------- */

    var photoBox = form.querySelector('.js-photo');
    var removeBtn = form.querySelector('.js-photo-remove');

    function showPhoto(url) {
      photoBox.innerHTML = url
        ? '<a href="' + esc(url) + '" target="_blank" rel="noopener" class="result-photo__link" data-help="result.photoView"><img src="' + esc(url) + '" alt="Scorecard photo"></a>'
        : '<p class="muted small">No photo yet.</p>';
      removeBtn.hidden = !url;
      form.querySelector('.js-photo-label').textContent = url ? 'Replace photo' : 'Add photo';
    }

    if (f.hasSlip) {
      ApiClient.post('getResultSlip', { fixtureId: f.fixtureId })
        .then(function (res) { showPhoto(res.hasImage ? res.imageUrl : ''); })
        .catch(function (err) { photoBox.innerHTML = '<p class="muted small">' + esc(err.message) + '</p>'; });
    }

    form.querySelector('.js-photo-file').addEventListener('change', function (ev) {
      var input = ev.target;
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      var label = input.closest('label');
      label.classList.add('is-busy');
      AccountSession.showDialogError('');
      WorkingIndicator.withWorking(
        ImageCompress.compressImage(file)
          .then(function (img) { return ApiClient.post('uploadResultSlip', { fixtureId: f.fixtureId, base64: img.base64, mimeType: img.mimeType }); })
          .then(function () { return ApiClient.post('commitResultSlip', { fixtureId: f.fixtureId }); })
          .then(function (res) { changed = true; showPhoto(res.imageUrl || ''); }),
        'Uploading photo…'
      ).catch(function (err) {
        AccountSession.showDialogError(err.message);
      }).then(function () { label.classList.remove('is-busy'); });
    });

    removeBtn.addEventListener('click', function () {
      ConfirmDialog.show({ title: 'Remove the scorecard photo?', confirmLabel: 'Remove', danger: true }).then(function (yes) {
        if (!yes) return;
        run(removeBtn, function () {
          return ApiClient.post('removeResultSlip', { fixtureId: f.fixtureId }).then(function () { changed = true; showPhoto(''); });
        });
      });
    });

    /* ---------- clear, approve ---------- */

    var clearBtn = form.querySelector('.js-result-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        ConfirmDialog.show({
          title: 'Clear this result?',
          message: 'The score is removed, with its scorecard photo, and the match goes back to unplayed. Breaks stay.',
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
          return ApiClient.post('approveFixtureResult', { fixtureId: f.fixtureId }).then(function (res) { done(res, 'Approved'); });
        });
      });
    }
    return form;
  }

  return { open: open };
})();
