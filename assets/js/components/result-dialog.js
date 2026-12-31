/**
 * ResultDialog: enter, change, clear or approve one fixture's result, with its scorecard photo
 * and (snooker) its breaks.
 * ResultDialog.open({ fixture, competition, club, onSaved })
 * Approvers' and club admins' results count at once; a player's waits for approval. The photo
 * and breaks are saved as soon as they are added, apart from the score; onSaved runs when the
 * score is saved, or when the dialog closes after a photo or break changed.
 * On a ladder, a result that would change a decided prize, or leave a challenge that could not have
 * been made (usually one dated into the past), comes back as LADDER_IMPACT: it is saved only once
 * the warning is accepted.
 * In a handicapped competition each name shows the handicap in force on the date played, and
 * follows the date field when it changes (the history is loaded once per dialog).
 */
var ResultDialog = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;

  /* ---------- rack icons (the score buttons, as in ierne-snooker) ---------- */

  // American pool balls: [colour, striped]. 8-ball rack order, apex first, the 8 in the middle.
  var POOL = { 1: '#f2c014', 2: '#1f4fb4', 3: '#d22b2b', 4: '#5b2a86', 5: '#f07c1b', 6: '#1f7a3a', 7: '#7a1f1f', 8: '#111111' };
  var POOL_RACK = [1, 9, 2, 10, 8, 3, 11, 7, 14, 4, 5, 13, 15, 6, 12];
  var RED = '#c42032';

  function ballSvg(x, y, r, fill, striped) {
    var stroke = 'rgba(0,0,0,0.45)';
    if (!striped) {
      return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="0.55"/>';
    }
    // A stripe: the colour, with white caps above and below the band.
    var h = r * 0.5;
    var w = Math.sqrt(r * r - h * h);
    var f2 = function (n) { return n.toFixed(2); };
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '"/>' +
      '<path fill="#f7f3e8" d="M' + f2(x - w) + ' ' + f2(y - h) + 'A' + r + ' ' + r + ' 0 0 1 ' + f2(x + w) + ' ' + f2(y - h) + 'Z' +
      'M' + f2(x + w) + ' ' + f2(y + h) + 'A' + r + ' ' + r + ' 0 0 1 ' + f2(x - w) + ' ' + f2(y + h) + 'Z"/>' +
      '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="none" stroke="' + stroke + '" stroke-width="0.55"/>';
  }

  /** A triangle of 15 balls, apex up: reds for snooker, pool balls for the pool games. */
  function rackSvg(gameType) {
    var out = '<svg class="score-rack__svg" viewBox="10 5.5 36 36" aria-hidden="true" focusable="false">';
    var i = 0;
    for (var row = 0; row < 5; row++) {
      for (var c = 0; c <= row; c++) {
        var x = +(28 + (c - row / 2) * 7.15).toFixed(2);
        var y = +(9 + row * 7.15).toFixed(2);
        var fill = RED;
        var striped = false;
        if (gameType !== 'snooker') {
          var n = POOL_RACK[i];
          fill = POOL[n > 8 ? n - 8 : n];
          striped = n > 8;
        }
        out += ballSvg(x, y, 3.35, fill, striped);
        i++;
      }
    }
    return out + '</svg>';
  }

  function stepper(side, name, value, gameType, hcHtml) {
    var rack = rackSvg(gameType);
    return '<div class="result-side" data-side="' + side + '">' +
      '<span class="result-side__name js-side-name">' + esc(name) + '<span class="js-side-hc">' + (hcHtml || '') + '</span></span>' +
      '<div class="result-side__stepper" role="group" aria-label="Score for ' + esc(name) + '" data-help="result.score">' +
      '<button type="button" class="score-rack score-rack--down" data-step="-1">' + rack + '</button>' +
      '<output class="result-side__num" aria-live="polite">' + esc(value) + '</output>' +
      '<button type="button" class="score-rack" data-step="1">' + rack + '</button>' +
      '</div>' +
      '<input type="hidden" name="score' + side.toUpperCase() + '" value="' + esc(value) + '">' +
      '</div>';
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
    if (League.isLadder(comp) && sa === sb) throw new Error('A ladder match needs a winner.');
    return { scoreA: sa, scoreB: sb };
  }

  /** "Entered by ann, 7 Dec 2026, 20:14" and "Approved by …" or "Awaiting approval", for a played match. */
  function auditHtml(f) {
    if (!League.hasResult(f)) return '';
    var entered = 'Entered' + (f.resultEnteredBy ? ' by ' + f.resultEnteredBy : '') +
      (f.resultPostedAt ? ', ' + Formatters.formatDateTime(f.resultPostedAt) : '');
    var approved = f.resultApproved
      ? 'Approved' + (f.resultApprovedBy ? ' by ' + f.resultApprovedBy : '') +
        (f.resultApprovedAt ? ', ' + Formatters.formatDateTime(f.resultApprovedAt) : '')
      : 'Awaiting approval';
    return '<p class="result-dialog__audit muted small" data-help="result.audit">' +
      esc(entered) + '<br>' + esc(approved) + '</p>';
  }

  /**
   * Handicapped competition: load the game's handicap history once, then show each side's
   * handicap as on the date in the form, again whenever the date changes.
   */
  function followHandicaps(form, f, comp) {
    var hist = null;
    var on = function (pid, date) {
      var rows = (pid && hist[pid]) || [];
      for (var i = 0; i < rows.length; i++) if (rows[i].effectiveDate <= date) return rows[i].handicap;
      return null;
    };
    var show = function () {
      if (!hist) return;
      var date = form.elements.matchDate.value || Formatters.todayIso();
      [['a', f.playerAId], ['b', f.playerBId]].forEach(function (s) {
        var el = form.querySelector('.result-side[data-side="' + s[0] + '"] .js-side-hc');
        if (el) el.innerHTML = League.handicapValueText(on(s[1], date));
      });
    };
    form.elements.matchDate.addEventListener('change', show);
    form.elements.matchDate.addEventListener('input', show);
    ApiClient.get('getHandicaps').then(function (res) {
      hist = {};
      // getHandicaps lists the history newest first.
      (res.handicaps || []).forEach(function (h) {
        if (h.gameType !== comp.gameType) return;
        (hist[h.playerId] = hist[h.playerId] || []).push(h);
      });
      Object.keys(hist).forEach(function (pid) {
        hist[pid].sort(function (x, y) { return x.effectiveDate < y.effectiveDate ? 1 : x.effectiveDate > y.effectiveDate ? -1 : 0; });
      });
      show();
    }).catch(function () { /* keep what the fixture brought */ });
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
      stepper('a', f.playerAName, played ? f.scoreA : 0, comp.gameType, comp.useHandicaps ? League.sideHandicapText(f, 'a', null) : '') +
      '<span class="result-dialog__v" aria-hidden="true">v</span>' +
      stepper('b', f.playerBName, played ? f.scoreB : 0, comp.gameType, comp.useHandicaps ? League.sideHandicapText(f, 'b', null) : '') +
      '</div>' +
      auditHtml(f) +
      '<label class="field"><span class="field__label">Date played</span>' +
      '<input class="field__input" name="matchDate" type="date" value="' + esc(f.matchDate || (played ? '' : Formatters.todayIso())) + '" data-help="result.date"></label>' +
      (snooker
        ? '<section class="result-extra" data-help="result.breaks"><h3 class="result-extra__title">Breaks</h3>' +
          '<ul class="result-breaks js-breaks"><li class="muted small">Loading&hellip;</li></ul>' +
          '<div class="result-breaks__add">' +
          '<label><span class="visually-hidden">Player</span><select class="field__input js-break-player" data-help="result.breakPlayer">' +
          '<option value="' + esc(f.playerAId) + '">' + esc(f.playerAName) + '</option>' +
          '<option value="' + esc(f.playerBId) + '">' + esc(f.playerBName) + '</option></select></label>' +
          '<label><span class="visually-hidden">Break</span><input class="field__input js-break-value" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" placeholder="Break" data-help="result.breakValue"></label>' +
          '<button type="button" class="btn btn--small js-break-add" data-help="result.breakAdd">Add</button>' +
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
        if (scores.scoreA === '' || (scores.scoreA === 0 && scores.scoreB === 0)) {
          throw new Error('Set the score with the racks' + (played ? ', or use Clear result.' : '.'));
        }
        return send(Object.assign({ fixtureId: f.fixtureId, matchDate: fm.elements.matchDate.value }, scores));
      },
      onClose: function () {
        if (!saved && changed && opts.onSaved) opts.onSaved({});
      }
    });

    /* ---------- Find a time (bottom left, while the match has no result) ---------- */

    var me = League.myPlayerId(club);
    if (!played && club.openingHours && typeof FindTime !== 'undefined' && me &&
        (me === f.playerAId || me === f.playerBId) && f.playerAId && f.playerBId) {
      var sched = f.schedule;
      var label = sched && sched.status === 'open'
        ? (sched.turnPlayerId === me ? 'Your turn: pick a time' : 'Arranging a time…')
        : sched && sched.status === 'agreed' ? 'Time agreed' : 'Find a time';
      form.querySelector('.account-dialog__actions').insertAdjacentHTML('afterbegin',
        '<button type="button" class="btn ft-open' + (sched && sched.turnPlayerId === me ? ' is-turn' : '') + '" data-help="result.findTime">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>' +
        esc(label) + '</button>');
      form.querySelector('.ft-open').addEventListener('click', function () {
        FindTime.open({ club: club, fixtureId: f.fixtureId, onChanged: opts.onSaved || null });
      });
    }

    /* ---------- score racks ---------- */

    var toWin = Math.floor(bestOf / 2) + 1;   // first to this many
    var scores = { a: played ? Number(f.scoreA) || 0 : 0, b: played ? Number(f.scoreB) || 0 : 0 };

    function canRaise(side) {
      return scores[side] < Math.min(toWin, bestOf) && scores.a + scores.b < bestOf;
    }

    function refreshScores() {
      ['a', 'b'].forEach(function (side) {
        var box = form.querySelector('.result-side[data-side="' + side + '"]');
        var other = side === 'a' ? 'b' : 'a';
        box.querySelector('.result-side__num').textContent = String(scores[side]);
        form.elements['score' + side.toUpperCase()].value = String(scores[side]);
        var down = box.querySelector('[data-step="-1"]');
        var up = box.querySelector('[data-step="1"]');
        down.disabled = scores[side] <= 0;
        up.disabled = !canRaise(side);
        down.setAttribute('aria-label', 'One ' + Formatters.frameWord(comp.gameType, false) + ' fewer (now ' + scores[side] + ')');
        up.setAttribute('aria-label', 'One ' + Formatters.frameWord(comp.gameType, false) + ' more (now ' + scores[side] + ')');
        var name = box.querySelector('.js-side-name');
        name.classList.toggle('is-winner', scores[side] >= toWin && scores[side] > scores[other]);
      });
    }

    if (comp.useHandicaps) followHandicaps(form, f, comp);

    form.querySelector('.result-dialog__scores').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-step]');
      if (!btn || btn.disabled) return;
      var side = btn.closest('.result-side').getAttribute('data-side');
      var step = Number(btn.getAttribute('data-step'));
      if (step > 0 && !canRaise(side)) return;
      if (step < 0 && scores[side] <= 0) return;
      scores[side] += step;
      AccountSession.showDialogError('');
      refreshScores();
    });
    refreshScores();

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
      }, function (err) {
        if (err.code !== 'LADDER_IMPACT' || data.acceptImpact) throw err;
        // Asked after this save has ended, so the working overlay isn't over the question.
        setTimeout(function () { askImpact(data, err.message); }, 0);
      });
    }

    function askImpact(data, what) {
      if (!form.isConnected) return;
      var clearing = data.scoreA === '';
      ConfirmDialog.show({
        title: 'This changes the ladder\'s past',
        message: what.replace(/\n/g, '\n\n') + '\n\n' + (clearing ? 'Clear the result anyway?' : 'Save the result anyway?'),
        confirmLabel: clearing ? 'Clear it anyway' : 'Save anyway',
        danger: true
      }).then(function (yes) {
        var btn = form.querySelector('.account-dialog__submit');
        if (yes) run(btn, function () { return send(Object.assign({}, data, { acceptImpact: true })); });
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
      // Digits only in the break box (no spinners: it is a text box with a number keypad).
      form.querySelector('.js-break-value').addEventListener('input', function (ev) {
        var clean = ev.target.value.replace(/\D/g, '').slice(0, 3);
        if (clean !== ev.target.value) ev.target.value = clean;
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
          message: 'The score is removed, with its breaks and scorecard photo, and the match goes back to unplayed.',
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
