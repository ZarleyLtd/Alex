/**
 * competitions.html (club admin): the club's competitions against its competition limit.
 * List view: create, archive or bring back. Manage view (?comp=), in tabs (&tab=, feedback-2026-12-16
 * item 3): General (summary, notes, a league's knockout stages), Players (groups, and who plays: group
 * per player, or tick and seed for a knockout), Fixtures (generate or delete them). Edit, Archive and
 * Delete stay above the tabs. A league can have knockout stages: knockouts linked to it
 * (parentCompId), added from its manage view or linked in a knockout's edit dialog.
 * A ladder (docs/plans/ladder.md) has its rules on General and its players with their starting
 * order on Players; it has no Fixtures tab (its matches are the challenges players make).
 */
var CompetitionsPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var comps = [];
  var current = null;   // { comp, groups, roster, players } in the manage view

  function brief(text, anchor) {
    BriefMessage.show(text, anchor || document.body, { durationMs: 1400 });
  }

  function fail(err) {
    BriefMessage.show(err.message || String(err), document.body, { durationMs: 2600 });
  }

  function find(compId) {
    return comps.filter(function (c) { return c.compId === compId; })[0] || null;
  }

  function liveCount() {
    return comps.filter(function (c) { return !c.archived; }).length;
  }

  function max() {
    return club.limits ? club.limits.maxCompetitions : 0;
  }

  function isFull() {
    return max() > 0 && liveCount() >= max();
  }

  /** A new ladder's rules (the server's DEFAULT_RULES, ladder.ts). */
  var LADDER_DEFAULTS = {
    range: 3, playDays: 14, maxOpen: 1, move: 'leapfrog', protectDays: 7, againDays: 28,
    prizes: [], mostDays: true, climber: false, mostPlayed: false
  };

  function metaText(c) {
    var bits = [Formatters.compTypeLabel(c.competitionType), Formatters.gameLabel(c.gameType), League.bestOfText(c.bestOf, c.gameType)];
    if (c.competitionType === 'league') bits.push(League.scoringText(c));
    if (League.isLadder(c) && c.ladderRules) bits.push('challenge up to ' + c.ladderRules.range + ' above');
    var parent = c.parentCompId && find(c.parentCompId);
    if (parent) bits.push('Knockout of ' + parent.name);
    if (c.entryFee != null) bits.push('Entry ' + Formatters.money(c.entryFee, club.currency));
    return bits.join(' · ');
  }

  /** Leagues a knockout can be a stage of: not archived, and not the competition itself. */
  function leagueOptions(selfId, selected) {
    return '<option value="">None</option>' + comps.filter(function (c) {
      return c.competitionType === 'league' && !c.archived && c.compId !== selfId;
    }).map(function (c) {
      return '<option value="' + esc(c.compId) + '"' + (c.compId === selected ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
  }

  /* ---------- list view ---------- */

  function renderList() {
    var usage = document.getElementById('comp-usage');
    usage.innerHTML = 'Competitions in use: <strong' + (isFull() ? ' class="is-full"' : '') + '>' + esc(Formatters.limitText(liveCount(), max())) + '</strong>. Archived ones don\'t count.' +
      (isFull() ? ' To start another, archive one or ask the main admin to raise the limit.' : '');
    var showArchived = document.getElementById('show-archived').checked;
    var list = comps.filter(function (c) { return showArchived || !c.archived; });
    var box = document.getElementById('comp-list');
    if (!comps.length) {
      box.innerHTML = '<p class="muted">No competitions yet. Use <strong>New competition</strong> to start one.</p>';
      return;
    }
    // Up and Down move a competition within its block of the list: current ones, then the rest
    // (the lists elsewhere show current competitions first too). Archived ones don't move.
    var block = function (c) { return c.archived ? 'a' : c.isCurrent ? 'c' : 'n'; };
    box.innerHTML = list.length ? '<ul class="admin-rows">' + list.map(function (c, i) {
      var canUp = !c.archived && i > 0 && block(list[i - 1]) === block(c);
      var canDown = !c.archived && i < list.length - 1 && block(list[i + 1]) === block(c);
      var total = c.matchCount != null ? c.matchCount : c.fixtureCount;
      var progress = League.isLadder(c)
        ? (c.fixtureCount ? c.playedCount + ' challenge' + (c.playedCount === 1 ? '' : 's') + ' played, ' + (c.fixtureCount - c.playedCount) + ' open' : 'no challenges yet')
        : c.fixtureCount ? c.playedCount + ' of ' + total + ' matches played' : 'no fixtures yet';
      return '<li class="admin-row' + (c.archived ? ' is-retired' : '') + '" data-comp="' + esc(c.compId) + '">' +
        '<div class="admin-row__main"><span class="admin-row__name">' + esc(c.name) + '</span>' +
        (c.archived ? ' <span class="badge badge--suspended">Archived</span>' : c.isCurrent ? ' <span class="badge">Current</span>' : '') +
        '<span class="admin-row__meta">' + esc(metaText(c)) + '</span>' +
        '<span class="admin-row__meta">' + c.playerCount + ' player' + (c.playerCount === 1 ? '' : 's') + ' · ' + esc(progress) + '</span>' +
        '</div><div class="admin-row__actions admin-row__actions--stack">' +
        (c.archived
          ? '<button type="button" class="btn btn--small" data-act="restore" data-help="comps.restore">Bring back</button>'
          : '<button type="button" class="btn btn--small btn--primary" data-act="manage" data-help="comps.manage">Manage</button>' +
            '<span class="comp-move">' +
            '<button type="button" class="btn btn--small" data-act="move-up" data-help="comps.moveUp" aria-label="' + esc('Move ' + c.name + ' up') + '"' + (canUp ? '' : ' disabled') + '>&#9650;</button>' +
            '<button type="button" class="btn btn--small" data-act="move-down" data-help="comps.moveDown" aria-label="' + esc('Move ' + c.name + ' down') + '"' + (canDown ? '' : ' disabled') + '>&#9660;</button>' +
            '</span>') +
        '</div></li>';
    }).join('') + '</ul>' : '<p class="muted">Every competition is archived. Tick <strong>Show archived</strong> to see them.</p>';
  }

  /** Up or Down on the list: the new order is what Home, Standings and the other lists use. */
  function moveComp(c, direction, btn) {
    Array.prototype.forEach.call(document.querySelectorAll('#comp-list .comp-move button'), function (b) { b.disabled = true; });
    ApiClient.post('moveCompetition', { compId: c.compId, direction: direction })
      .then(loadComps)
      .catch(fail)
      .then(function () {
        renderList();
        var again = document.querySelector('#comp-list [data-comp="' + c.compId + '"] [data-act="move-' + direction + '"]');
        if (again && !again.disabled) again.focus();
      });
  }

  function loadComps() {
    return ApiClient.get('getCompetitions', { archived: 1 }).then(function (res) {
      comps = res.competitions || [];
    });
  }

  function showList() {
    current = null;
    League.setCompInQuery('');
    setTabInQuery('');
    document.getElementById('comp-manage-view').hidden = true;
    document.getElementById('comp-list-view').hidden = false;
    renderList();
    window.scrollTo(0, 0);
  }

  /* ---------- create / edit ---------- */

  function options(map, selected) {
    return Object.keys(map).map(function (k) {
      return '<option value="' + esc(k) + '"' + (k === selected ? ' selected' : '') + '>' + esc(map[k]) + '</option>';
    }).join('');
  }

  function bestOfOptions(selected) {
    var out = '';
    for (var n = 1; n <= 25; n += 2) out += '<option value="' + n + '"' + (n === selected ? ' selected' : '') + '>' + n + '</option>';
    return out;
  }

  /**
   * The competition's fields apart from its name: in the New competition dialog, and on an existing
   * competition's General tab (feedback 2026-12-17: the Edit dialog's fields moved there; the name
   * is edited in place).
   */
  /** One prize date's row in the ladder rules: name, date, remove. */
  function prizeRowHtml(p) {
    return '<div class="ladder-prize-row">' +
      '<label class="field"><span class="visually-hidden">Prize name</span><input class="field__input js-prize-name" maxlength="60" placeholder="e.g. Top at Christmas" value="' + esc(p.name || '') + '" data-help="comps.ladderPrizeName"></label>' +
      '<label class="field"><span class="visually-hidden">Prize date</span><input class="field__input js-prize-date" type="date" value="' + esc(p.date || '') + '" data-help="comps.ladderPrizeDate"></label>' +
      '<button type="button" class="btn btn--small btn--quiet" data-ladder-prize="remove" aria-label="Remove this prize date" data-help="comps.ladderPrizeRemove">&times;</button></div>';
  }

  /** A ladder's rules, on General and in New competition (shown when the format is Ladder). */
  function ladderFieldsHtml(x) {
    var r = {};
    Object.keys(LADDER_DEFAULTS).forEach(function (k) { r[k] = x.ladderRules && x.ladderRules[k] !== undefined ? x.ladderRules[k] : LADDER_DEFAULTS[k]; });
    var num = function (name, label, v, min, max, help) {
      return '<label class="field"><span class="field__label">' + esc(label) + '</span><input class="field__input" name="' + name + '" type="number" min="' + min + '" max="' + max +
        '" step="1" inputmode="numeric" value="' + esc(v) + '" data-help="' + help + '"></label>';
    };
    var check = function (name, on, label, help) {
      return '<label class="check"><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + ' data-help="' + help + '"> ' + label + '</label>';
    };
    return '<fieldset class="ladder-fields js-ladder"><legend>Ladder rules</legend>' +
      '<div class="field-row">' + num('ladderRange', 'Challenge up to (places above)', r.range, 1, 20, 'comps.ladderRange') +
      num('ladderPlayDays', 'Play within (days)', r.playDays, 1, 90, 'comps.ladderPlayDays') + '</div>' +
      '<div class="field-row">' + num('ladderMaxOpen', 'Open challenges per player', r.maxOpen, 1, 5, 'comps.ladderMaxOpen') +
      '<label class="field"><span class="field__label">When the challenger wins</span><select class="field__input" name="ladderMove" data-help="comps.ladderMove">' +
      options({ leapfrog: 'Jumps above (others drop one)', swap: 'Swap places' }, r.move) + '</select></label></div>' +
      '<div class="field-row">' + num('ladderProtect', 'Protected after defending (days)', r.protectDays, 0, 90, 'comps.ladderProtect') +
      num('ladderAgain', 'Same two players again after (days)', r.againDays, 0, 365, 'comps.ladderAgain') + '</div>' +
      '<p class="field__hint">Overdue challenges wait for a club admin to award or call off. 0 turns the last two off. A change applies to challenges made after it.</p>' +
      '<p class="field__label ladder-fields__sub">Prizes</p>' +
      '<p class="field__hint">Top of the ladder on a date, for example Christmas or the season\'s end.</p>' +
      '<div class="js-prizes">' + (r.prizes || []).map(prizeRowHtml).join('') + '</div>' +
      '<p><button type="button" class="btn btn--small" data-ladder-prize="add" data-help="comps.ladderPrizeAdd">Add prize date</button></p>' +
      check('ladderMostDays', r.mostDays, 'Most days at the top', 'comps.ladderMostDays') +
      check('ladderClimber', r.climber, 'Biggest climber (most places gained)', 'comps.ladderClimber') +
      check('ladderMostPlayed', r.mostPlayed, 'Most challenges played', 'comps.ladderMostPlayed') +
      '</fieldset>';
  }

  /** The ladder rules as upsertCompetition takes them. */
  function readLadderRules(form) {
    var el = form.elements;
    var prizes = [];
    Array.prototype.forEach.call(form.querySelectorAll('.ladder-prize-row'), function (row) {
      var name = row.querySelector('.js-prize-name').value.trim();
      var date = row.querySelector('.js-prize-date').value;
      if (!name && !date) return;
      if (!name) throw new Error('Give each prize date a name.');
      if (!date) throw new Error(name + ': choose a date.');
      prizes.push({ name: name, date: date });
    });
    return {
      range: el.ladderRange.value, playDays: el.ladderPlayDays.value, maxOpen: el.ladderMaxOpen.value,
      move: el.ladderMove.value, protectDays: el.ladderProtect.value, againDays: el.ladderAgain.value,
      prizes: prizes, mostDays: el.ladderMostDays.checked, climber: el.ladderClimber.checked, mostPlayed: el.ladderMostPlayed.checked
    };
  }

  function compFieldsHtml(x, c) {
    var hasFixtures = !!c && c.fixtureCount > 0;
    return '<label class="field"><span class="field__label">Format</span><select class="field__input" name="competitionType" data-help="comps.type"' + (hasFixtures ? ' disabled' : '') + '>' +
      options({ league: 'League', knockout: 'Knockout', 'double-eliminator': 'Double elimination', ladder: 'Ladder' }, x.competitionType) + '</select>' +
      (hasFixtures ? '<span class="field__hint">' + (League.isLadder(c) ? 'A ladder with challenges stays a ladder.' : 'Delete the fixtures to change the format.') + '</span>' : '') + '</label>' +
      // Game and Best of share a row; Best of is only as wide as its label (feedback 2026-12-17).
      '<div class="field-row field-row--game">' +
      '<label class="field"><span class="field__label">Game</span><select class="field__input" name="gameType" data-help="comps.game">' + options(Formatters.GAME_LABELS, x.gameType) + '</select></label>' +
      '<label class="field field--bestof"><span class="field__label">Best of</span><select class="field__input" name="bestOf" data-help="comps.bestOf">' + bestOfOptions(x.bestOf) + '</select></label>' +
      '</div>' +
      '<p class="field__hint field-row__hint">Best of: frames (racks in pool) per match.<span class="js-not-ladder"> Rounds and single matches can differ on the Fixtures tab.</span></p>' +
      ladderFieldsHtml(x) +
      '<div class="field-row js-scoring">' +
      '<label class="field"><span class="field__label">Points for a win</span><input class="field__input" name="pointsPerWin" type="number" min="0" max="10" step="1" value="' + esc(x.pointsPerWin) + '" data-help="comps.pointsPerWin"></label>' +
      '<label class="field"><span class="field__label">Points per frame won</span><input class="field__input" name="pointsPerFrame" type="number" min="0" max="10" step="1" value="' + esc(x.pointsPerFrame) + '" data-help="comps.pointsPerFrame"></label>' +
      '</div>' +
      '<label class="field js-stage"><span class="field__label">Knockout stage of</span><select class="field__input" name="parentCompId" data-help="comps.stageOf">' +
      leagueOptions(c ? c.compId : '', x.parentCompId || '') + '</select>' +
      '<span class="field__hint">A league this knockout follows on from. It then shows with the league on Home, Standings and Fixtures.</span></label>' +
      '<p class="field__hint js-scoring">2 and 0 scores wins only; 0 and 1 scores a point for every frame won. Ties are split by frame difference, then the results between the tied players.</p>' +
      '<div class="field-row field-row--pair">' +
      '<label class="field"><span class="field__label">Starts</span><input class="field__input" type="date" name="startsOn" value="' + esc(x.startsOn) + '" data-help="comps.dates"></label>' +
      '<label class="field"><span class="field__label">Ends</span><input class="field__input" type="date" name="endsOn" value="' + esc(x.endsOn) + '" data-help="comps.dates"></label>' +
      '</div>' +
      '<div class="field-row field-row--pair">' +
      '<label class="field"><span class="field__label">Entry fee (' + esc(club.currency || '€') + ')</span><input class="field__input" name="entryFee" inputmode="decimal" maxlength="10" placeholder="None" value="' + esc(x.entryFee == null ? '' : Formatters.amount(x.entryFee)) + '" data-help="comps.entryFee"></label>' +
      '<label class="field"><span class="field__label">Payment methods</span><input class="field__input" name="paymentMethods" maxlength="340" placeholder="e.g. Revolut, Bank transfer" value="' + esc((x.paymentMethods || []).join(', ')) + '" data-help="comps.paymentMethods"></label>' +
      '</div>' +
      '<p class="field__hint field-row__hint">Optional. Club admins track who has paid on Entry fees. Cash and Other are always offered; add other ways to pay, separated by commas.</p>' +
      '<div class="field-row">' +
      '<label class="field js-snooker"><span class="field__label">Smallest break to list</span><input class="field__input" name="minTopBreak" type="number" min="0" max="147" step="1" inputmode="numeric" value="' + esc(x.minTopBreak || 0) + '" data-help="comps.minTopBreak">' +
      '<span class="field__hint">Top Breaks lists this competition\'s breaks of at least this. 0 lists every break.</span></label>' +
      '</div>' +
      '<label class="check"><input type="checkbox" name="isCurrent"' + (x.isCurrent ? ' checked' : '') + ' data-help="comps.current"> Current: shown first on Home, Standings and Fixtures</label>' +
      '<label class="check"><input type="checkbox" name="useHandicaps"' + (x.useHandicaps ? ' checked' : '') + ' data-help="comps.handicaps"> Handicapped: show each player\'s handicap beside their name</label>' +
      '<label class="check js-scoring"><input type="checkbox" name="showSitOuts"' + (x.showSitOuts !== false ? ' checked' : '') + ' data-help="comps.sitOuts"> Show who sits out each week (when a group has an odd number of players)</label>' +
      '<label class="field"><span class="field__label">Notes</span><textarea class="field__input" name="notes" rows="3" maxlength="4000" data-help="comps.notes">' + esc(x.notes) + '</textarea></label>';
  }

  /** The fields as upsertCompetition takes them, checked; name given separately. */
  function readCompPayload(el, name) {
    if (!name) throw new Error('Enter a name.');
    if (el.competitionType.value === 'league' && !Number(el.pointsPerWin.value) && !Number(el.pointsPerFrame.value)) {
      throw new Error('A league needs points for a win or for each frame won.');
    }
    var fee = el.entryFee.value.trim().replace(',', '.');
    if (fee && !/^\d{1,7}(\.\d{1,2})?$/.test(fee)) throw new Error('The entry fee is an amount such as 10 or 7.50.');
    var minBreak = Number(el.minTopBreak.value || 0);
    if (!Number.isInteger(minBreak) || minBreak < 0 || minBreak > 147) throw new Error('The smallest break is a whole number from 0 to 147.');
    return {
      name: name,
      competitionType: el.competitionType.value,
      gameType: el.gameType.value,
      bestOf: Number(el.bestOf.value),
      pointsPerWin: el.pointsPerWin.value,
      pointsPerFrame: el.pointsPerFrame.value,
      startsOn: el.startsOn.value,
      endsOn: el.endsOn.value,
      isCurrent: el.isCurrent.checked,
      useHandicaps: el.useHandicaps.checked,
      showSitOuts: el.showSitOuts.checked,
      notes: el.notes.value,
      entryFee: fee,
      paymentMethods: el.paymentMethods.value,
      minTopBreak: minBreak,
      parentCompId: el.competitionType.value === 'league' || el.competitionType.value === 'ladder' ? '' : el.parentCompId.value,
      ladderRules: el.competitionType.value === 'ladder' ? readLadderRules(el.competitionType.form) : undefined
    };
  }

  /** The competition as saved, as upsertCompetition takes it (for a rename that changes nothing else). */
  function savedPayload(c, name) {
    return {
      compId: c.compId, name: name, competitionType: c.competitionType, gameType: c.gameType, bestOf: c.bestOf,
      pointsPerWin: c.pointsPerWin, pointsPerFrame: c.pointsPerFrame, startsOn: c.startsOn, endsOn: c.endsOn,
      isCurrent: c.isCurrent, useHandicaps: c.useHandicaps, showSitOuts: c.showSitOuts,
      notes: c.notes   // entry fee, smallest break and league link are left out: the server keeps them
    };
  }

  /**
   * Shows the scoring fields for a league, the league link for a knockout, the ladder rules for a
   * ladder, the smallest break for snooker. Adds and removes a ladder's prize dates.
   */
  function wireCompForm(form) {
    var typeSel = form.elements.competitionType;
    var each = function (sel, fn) { Array.prototype.forEach.call(form.querySelectorAll(sel), fn); };
    var sync = function () {
      var t = typeSel.value;
      each('.js-scoring', function (n) { n.hidden = t !== 'league'; });
      each('.js-stage', function (n) { n.hidden = t === 'league' || t === 'ladder'; });
      each('.js-ladder', function (n) { n.hidden = t !== 'ladder'; });
      each('.js-not-ladder', function (n) { n.hidden = t === 'ladder'; });
      each('.js-snooker', function (n) { n.hidden = form.elements.gameType.value !== 'snooker'; });
    };
    typeSel.addEventListener('change', sync);
    form.elements.gameType.addEventListener('change', sync);
    form.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ladder-prize]');
      if (!b) return;
      var box = form.querySelector('.js-prizes');
      if (b.getAttribute('data-ladder-prize') === 'add') {
        box.insertAdjacentHTML('beforeend', prizeRowHtml({}));
        box.lastElementChild.querySelector('input').focus();
      } else {
        b.closest('.ladder-prize-row').remove();
      }
      form.dispatchEvent(new Event('change', { bubbles: true }));   // marks General as changed
    });
    sync();
  }

  /** New competition. preset: fields for it (e.g. a league's knockout stage). */
  function openEdit(c, preset) {
    if (isFull()) {
      ConfirmDialog.show({
        title: 'Competition limit reached',
        message: 'The club has ' + liveCount() + ' of ' + max() + ' competitions. Archive one, or ask the main admin to raise the limit.',
        confirmLabel: 'OK',
        cancelLabel: 'Close'
      });
      return;
    }
    var x = {
      name: '', competitionType: 'league', gameType: club.defaultGame || 'snooker', bestOf: 3,
      pointsPerWin: 2, pointsPerFrame: 0, startsOn: '', endsOn: '', isCurrent: true, useHandicaps: false, showSitOuts: true, notes: '',
      parentCompId: '', minTopBreak: 0, entryFee: null, paymentMethods: [], ladderRules: null
    };
    if (preset) Object.keys(preset).forEach(function (k) { x[k] = preset[k]; });
    var form = AccountSession.openDialog({
      title: 'New competition',
      className: 'account-dialog__card--wide',
      body: '<label class="field"><span class="field__label">Name</span><input class="field__input" name="name" maxlength="120" required value="' + esc(x.name) + '" placeholder="e.g. Winter League" data-help="comps.name"></label>' +
        compFieldsHtml(x, null),
      submitLabel: 'Create',
      onSubmit: function (fm) {
        var payload = readCompPayload(fm.elements, fm.elements.name.value.trim());
        return ApiClient.post('upsertCompetition', payload).then(function (res) {
          AccountSession.closeDialog();
          brief('Competition created');
          return loadComps().then(function () { return showManage(res.competition.compId); });
        });
      }
    });
    wireCompForm(form);
  }

  /* ---------- the name, edited in place (Edit) ---------- */

  function startRename() {
    var h1 = document.querySelector('#comp-manage-view .js-comp-title');
    if (!h1 || h1.querySelector('input')) return;
    var c = current.comp;
    h1.innerHTML = '<span class="comp-rename"><label class="visually-hidden" for="comp-rename-input">Competition name</label>' +
      '<input id="comp-rename-input" class="field__input comp-rename__input" maxlength="120" value="' + esc(c.name) + '" data-help="comps.name">' +
      '<button type="button" class="btn btn--small btn--quiet" data-act="rename-cancel" data-help="comps.renameCancel">Cancel</button></span>';
    var input = h1.querySelector('input');
    input.focus();
    input.select();
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); saveAll(); }
      else if (ev.key === 'Escape') { ev.preventDefault(); cancelRename(); }
    });
  }

  function titleHtml(c) {
    return esc(c.name) + (c.isCurrent ? ' <span class="badge">Current</span>' : '');
  }

  function cancelRename() {
    var h1 = document.querySelector('#comp-manage-view .js-comp-title');
    if (h1) h1.innerHTML = titleHtml(current.comp);
    updateSave();
  }

  /** Back to the list; asks first when something isn't saved. */
  function leaveManage() {
    if (!anyUnsaved()) { showList(); return; }
    ConfirmDialog.show({
      title: 'Leave without saving?',
      message: 'Your changes to ' + current.comp.name + ' aren\'t saved. Press Save to keep them.',
      confirmLabel: 'Leave',
      danger: true
    }).then(function (yes) { if (yes) showList(); });
  }

  /* ---------- archive, restore, delete ---------- */

  function setArchived(c, archived) {
    return WorkingIndicator.withWorking(ApiClient.post('setCompetitionArchived', { compId: c.compId, archived: archived }), 'Saving…')
      .then(function () {
        brief(archived ? 'Archived' : 'Brought back');
        return loadComps();
      })
      .then(showList)
      .catch(fail);
  }

  function liveStages(c) {
    return League.stagesOf(comps, c.compId);
  }

  function confirmArchive(c) {
    var stages = liveStages(c);
    ConfirmDialog.show({
      title: 'Archive ' + c.name + '?',
      message: 'It leaves the club\'s pages and stops counting against the limit. Its results are kept, and you can bring it back later.',
      confirmLabel: 'Archive'
    }).then(function (yes) {
      if (!yes) return;
      if (!stages.length) return setArchived(c, true);
      return ConfirmDialog.show({
        title: 'Also archive its knockout?',
        message: stages.map(function (k) { return k.name; }).join(', ') + (stages.length === 1 ? ' is a knockout stage' : ' are knockout stages') +
          ' of ' + c.name + '. Archive ' + (stages.length === 1 ? 'it' : 'them') + ' too?',
        confirmLabel: 'Archive both',
        cancelLabel: 'Just the league'
      }).then(function (both) {
        var work = (both ? stages : []).reduce(function (p, k) {
          return p.then(function () { return ApiClient.post('setCompetitionArchived', { compId: k.compId, archived: true }); });
        }, Promise.resolve());
        return WorkingIndicator.withWorking(work, 'Saving…').then(function () { return setArchived(c, true); }).catch(fail);
      });
    });
  }

  /**
   * Only an empty competition can be deleted (feedback 2026-12-17): its fixtures go first (and those
   * with results can't), then its players. Otherwise the dialog says what is left, and suggests Archive.
   */
  function confirmDelete(c) {
    var stages = liveStages(c);
    if (League.isLadder(c) && (c.fixtureCount || c.playerCount)) {
      ConfirmDialog.show({
        title: 'Not empty yet',
        message: c.name + ' still has ' + (c.fixtureCount ? c.fixtureCount + ' challenge' + (c.fixtureCount === 1 ? '' : 's') : c.playerCount + ' player' + (c.playerCount === 1 ? '' : 's')) +
          '. Open challenges can be called off on Fixtures; played ones stay. To keep it with its results, archive it instead.',
        confirmLabel: 'OK',
        cancelLabel: 'Close'
      });
      return;
    }
    if (c.fixtureCount || c.playerCount) {
      var left = [c.fixtureCount ? c.fixtureCount + ' fixture' + (c.fixtureCount === 1 ? '' : 's') : '',
        c.playerCount ? c.playerCount + ' player' + (c.playerCount === 1 ? '' : 's') : ''].filter(Boolean).join(' and ');
      ConfirmDialog.show({
        title: 'Not empty yet',
        message: c.name + ' still has ' + left + '. Delete its fixtures on the Fixtures tab' + (c.playedCount ? ' (matches with a result can\'t be deleted)' : '') +
          ', then take its players out on the Players tab. To keep it with its results, archive it instead.',
        confirmLabel: 'OK',
        cancelLabel: 'Close'
      });
      return;
    }
    ConfirmDialog.show({
      title: 'Delete ' + c.name + '?',
      message: 'It has no players or fixtures. Its groups go too. This can\'t be undone.' +
        (stages.length ? ' Its knockout stage (' + stages.map(function (k) { return k.name; }).join(', ') + ') is kept, as a competition of its own.' : ''),
      confirmLabel: 'Delete',
      danger: true
    }).then(function (yes) {
      if (!yes) return;
      WorkingIndicator.withWorking(ApiClient.post('deleteCompetition', { compId: c.compId }), 'Deleting…')
        .then(function () {
          brief('Competition deleted');
          return loadComps().then(showList);
        })
        .catch(fail);
    });
  }

  /* ---------- manage view ---------- */

  function loadManage(compId) {
    var ladder = League.isLadder(find(compId));
    return Promise.all([
      ApiClient.get('getCompetitionGroups', { compId: compId }),
      ApiClient.get('getPlayers', { comp: compId }),
      ApiClient.get('getPlayers'),
      ApiClient.get('getFixtures', { comp: compId }),
      // A ladder: its order now and whether it has started; handicaps for "By handicap".
      ladder ? ApiClient.get('getLadder', { comp: compId }) : null,
      ladder ? ApiClient.get('getHandicaps') : null
    ]).then(function (r) {
      var c = find(compId) || r[0].competition;
      var onFixtures = {};
      (r[3].fixtures || []).forEach(function (f) {
        if (f.playerAId) onFixtures[f.playerAId] = true;
        if (f.playerBId) onFixtures[f.playerBId] = true;
      });
      var hc = {};
      ((r[5] && r[5].latest) || []).forEach(function (h) { if (h.gameType === c.gameType) hc[h.playerId] = h.handicap; });
      current = { comp: c, groups: r[0].groups || [], roster: r[1].players || [], players: r[2].players || [], onFixtures: onFixtures,
        ladder: r[4], handicaps: hc };
    });
  }

  /** tabId: the tab to open ('general' when left out, e.g. moving between a league and its stage). */
  function showManage(compId, tabId) {
    rosterOrder = null;
    ladderDraft = null;
    return loadManage(compId).then(function () {
      League.setCompInQuery(compId);
      tab = tabId || 'general';
      if (!tabsOf(current.comp).some(function (t) { return t.id === tab; })) tab = 'general';
      setTabInQuery(tab);
      document.getElementById('comp-list-view').hidden = true;
      document.getElementById('comp-manage-view').hidden = false;
      renderManage();
      window.scrollTo(0, 0);
    }).catch(function (err) {
      fail(err);
      showList();
    });
  }

  function refreshManage() {
    var id = current.comp.compId;
    return loadComps().then(function () { return loadManage(id); }).then(renderManage);
  }

  function groupsSection() {
    var c = current.comp;
    if (League.isBracket(c) || League.isLadder(c)) return '';
    return '<section class="section card manage__groups">' +
      '<div class="manage__head"><h2>Groups</h2>' +
      '<button type="button" class="btn btn--small" data-act="group-add" data-help="comps.groupAdd">Add group</button></div>' +
      '<p class="muted small">Each group plays its own round robin and has its own table. Most leagues need just one.</p>' +
      '<ul class="admin-rows">' + current.groups.map(function (g) {
        return '<li class="admin-row" data-group="' + esc(g.groupId) + '">' +
          '<div class="admin-row__main"><span class="admin-row__name">' + esc(g.name) + '</span>' +
          '<span class="admin-row__meta">' + g.playerCount + ' player' + (g.playerCount === 1 ? '' : 's') + '</span></div>' +
          '<div class="admin-row__actions">' +
          '<button type="button" class="btn btn--small" data-act="group-rename" data-help="comps.groupRename">Rename</button>' +
          (current.groups.length > 1 ? '<button type="button" class="btn btn--small btn--quiet" data-act="group-delete" data-help="comps.groupDelete">Delete</button>' : '') +
          '</div></li>';
      }).join('') + '</ul></section>';
  }

  function rosterRows() {
    var c = current.comp;
    var bracket = League.isBracket(c);
    var byId = {};
    current.roster.forEach(function (r) { byId[r.playerId] = r; });
    var list = current.players.filter(function (p) { return p.active || byId[p.playerId]; });
    // Players in the competition first, then the rest. The order is kept until the competition is
    // opened again, so a tick or a save doesn't move rows about.
    if (!rosterOrder || rosterOrder.compId !== c.compId) {
      rosterOrder = { compId: c.compId, ids: list.filter(function (p) { return byId[p.playerId]; })
        .concat(list.filter(function (p) { return !byId[p.playerId]; })).map(function (p) { return p.playerId; }) };
    }
    var at = {};
    rosterOrder.ids.forEach(function (id, i) { at[id] = i; });
    list = list.map(function (p, i) { return { p: p, k: at[p.playerId] != null ? at[p.playerId] : rosterOrder.ids.length + i }; })
      .sort(function (a, b) { return a.k - b.k; }).map(function (x) { return x.p; });
    if (!list.length) {
      return '<p class="muted">The club has no players yet. Add them on the <a href="' + esc(AppConfig.pageUrl('players.html')) + '">Players</a> page.</p>';
    }
    var groupOpts = function (sel, fixed) {
      return '<option value=""' + (fixed ? ' disabled' : '') + '>Not playing</option>' + current.groups.map(function (g) {
        return '<option value="' + esc(g.groupId) + '"' + (g.groupId === sel ? ' selected' : '') + '>' + esc(g.name) + '</option>';
      }).join('');
    };
    return '<ul class="roster">' + list.map(function (p) {
      var r = byId[p.playerId];
      var fixed = !!(r && current.onFixtures[p.playerId]);   // on fixtures: can't be taken out
      var lock = fixed ? ' disabled title="On fixtures: delete their fixtures first to take them out"' : '';
      var label = '<span class="roster__name">' + esc(p.playerName) + (p.active ? '' : ' <span class="badge badge--suspended">Retired</span>') +
        (fixed ? ' <span class="roster__lock" title="On fixtures">on fixtures</span>' : '') + '</span>';
      if (bracket) {
        return '<li class="roster__row" data-player="' + esc(p.playerId) + '" data-name="' + esc(p.playerName.toLowerCase()) + '">' +
          '<label class="roster__tick"><input type="checkbox" class="js-in"' + (r ? ' checked' : '') + lock + ' data-help="comps.rosterTick"> ' + label + '</label>' +
          '<label class="roster__seed"><span class="visually-hidden">Seed for ' + esc(p.playerName) + '</span>' +
          '<input type="number" class="field__input js-seed" min="1" max="1024" step="1" placeholder="Seed" value="' + (r && r.seed ? r.seed : '') + '" data-help="comps.seed"></label></li>';
      }
      if (current.groups.length === 1) {
        return '<li class="roster__row" data-player="' + esc(p.playerId) + '" data-name="' + esc(p.playerName.toLowerCase()) + '">' +
          '<label class="roster__tick"><input type="checkbox" class="js-in" value="' + esc(current.groups[0].groupId) + '"' + (r ? ' checked' : '') + lock + ' data-help="comps.rosterTick"> ' + label + '</label></li>';
      }
      return '<li class="roster__row" data-player="' + esc(p.playerId) + '" data-name="' + esc(p.playerName.toLowerCase()) + '">' + label +
        '<label class="roster__group"><span class="visually-hidden">Group for ' + esc(p.playerName) + '</span>' +
        '<select class="field__input js-group" data-help="comps.rosterGroup">' + groupOpts(r ? r.groupId : '', fixed) + '</select></label></li>';
    }).join('') + '</ul>';
  }

  /* ---------- a ladder's Players tab: who is on it, in starting order ---------- */

  var ladderDraft = null;   // { compId, ids }: the order on screen (top first), saved with Save

  function ladderStarted() {
    return !!(current.ladder && current.ladder.started);
  }

  function ladderIds() {
    if (!ladderDraft || ladderDraft.compId !== current.comp.compId) {
      // The ladder as it stands (its replayed order once started; the seed order before).
      var ids = current.ladder && current.ladder.players ? current.ladder.players.map(function (p) { return p.playerId; }) : [];
      ladderDraft = { compId: current.comp.compId, ids: ids };
    }
    return ladderDraft.ids;
  }

  function ladderPlayersSection() {
    var started = ladderStarted();
    var ids = ladderIds();
    var saved = {};
    (current.ladder && current.ladder.players || []).forEach(function (p) { saved[p.playerId] = true; });
    var byId = {};
    current.players.forEach(function (p) { byId[p.playerId] = p; });
    var hc = function (id) { return current.handicaps[id] != null ? League.handicapValueText(current.handicaps[id]) : ''; };
    var rows = ids.map(function (id, i) {
      var p = byId[id] || { playerName: '?' };
      var fixed = !!current.onFixtures[id];
      var locked = started && saved[id];   // already on a started ladder: its place comes from results
      return '<li class="ladder-order__row" data-player="' + esc(id) + '">' +
        '<span class="ladder-order__pos">' + (i + 1) + '</span>' +
        '<span class="ladder-order__name">' + esc(p.playerName) + hc(id) + (started && !saved[id] ? ' <span class="badge badge--brass">joins at the bottom</span>' : '') + '</span>' +
        (locked ? '' :
          '<button type="button" class="btn btn--small" data-act="ladder-up" aria-label="' + esc('Move ' + p.playerName + ' up') + '" data-help="comps.ladderOrderMove"' + (i === 0 || (started && saved[ids[i - 1]]) ? ' disabled' : '') + '>&#9650;</button>' +
          '<button type="button" class="btn btn--small" data-act="ladder-down" aria-label="' + esc('Move ' + p.playerName + ' down') + '" data-help="comps.ladderOrderMove"' + (i === ids.length - 1 ? ' disabled' : '') + '>&#9660;</button>') +
        (fixed ? '<span class="roster__lock" title="Has challenges">has challenges</span>'
          : '<button type="button" class="btn btn--small btn--quiet" data-act="ladder-remove" aria-label="' + esc('Take ' + p.playerName + ' off the ladder') + '" data-help="comps.ladderRemove">Take off</button>') +
        '</li>';
    }).join('');
    var on = {};
    ids.forEach(function (id) { on[id] = true; });
    var others = current.players.filter(function (p) { return p.active && !on[p.playerId]; });
    var hint = started
      ? 'The ladder has started, so its order comes from the results. Players you add join at the bottom, in the order added.'
      : 'Put the players in their starting order: move them with the arrows, or use a random draw or their handicaps. The order is fixed once the first challenge is made; after that, new players join at the bottom.';
    return '<section class="section card manage__players">' +
      '<div class="manage__head"><h2>On the ladder <span class="muted small js-roster-count">' + ids.length + '</span></h2>' +
      (started ? '' : '<span class="btn-row"><button type="button" class="btn btn--small" data-act="ladder-draw" data-help="comps.ladderDraw">Random draw</button>' +
        '<button type="button" class="btn btn--small" data-act="ladder-by-hc" data-help="comps.ladderByHc"' + (Object.keys(current.handicaps).length ? '' : ' disabled title="No handicaps for this game"') + '>By handicap</button></span>') +
      '</div><p class="muted small">' + esc(hint) + '</p>' +
      (rows ? '<ol class="ladder-order">' + rows + '</ol>' : '<p class="muted">Nobody yet. Add players below.</p>') +
      '</section>' +
      '<section class="section card manage__players">' +
      '<div class="manage__head"><h2>Add players</h2></div>' +
      (others.length
        ? '<label class="filter-bar__item filter-bar__item--grow"><span>Find</span><input type="search" class="field__input js-roster-search" placeholder="Name" autocomplete="off" data-help="comps.rosterSearch"></label>' +
          '<ul class="roster">' + others.map(function (p) {
            return '<li class="roster__row" data-player="' + esc(p.playerId) + '" data-name="' + esc(p.playerName.toLowerCase()) + '">' +
              '<span class="roster__name">' + esc(p.playerName) + hc(p.playerId) + '</span>' +
              '<button type="button" class="btn btn--small" data-act="ladder-add" data-help="comps.ladderAdd">Add</button></li>';
          }).join('') + '</ul>'
        : '<p class="muted small">Every active player is on the ladder. Add players to the club on the <a href="' + esc(AppConfig.pageUrl('players.html')) + '">Players</a> page.</p>') +
      '</section>';
  }

  /** Re-draws the ladder Players tab after a change to the order on screen (not saved yet). */
  function redrawLadderPlayers() {
    var box = document.getElementById('comp-panel-players');
    if (!box) return;
    var search = box.querySelector('.js-roster-search');
    var q = search ? search.value : '';
    box.innerHTML = ladderPlayersSection();
    var again = box.querySelector('.js-roster-search');
    if (again && q) { again.value = q; again.dispatchEvent(new Event('input', { bubbles: true })); }
    rosterDirty = true;
    updateSave();
  }

  function ladderAction(act, btn) {
    var ids = ladderIds();
    var row = btn.closest('[data-player]');
    var id = row && row.getAttribute('data-player');
    var i = ids.indexOf(id);
    if (act === 'ladder-up' && i > 0) { ids.splice(i, 1); ids.splice(i - 1, 0, id); }
    else if (act === 'ladder-down' && i >= 0 && i < ids.length - 1) { ids.splice(i, 1); ids.splice(i + 1, 0, id); }
    else if (act === 'ladder-remove' && i >= 0) ids.splice(i, 1);
    else if (act === 'ladder-add' && i < 0) ids.push(id);
    else if (act === 'ladder-draw') {
      for (var k = ids.length - 1; k > 0; k--) { var j = Math.floor(Math.random() * (k + 1)); var t = ids[k]; ids[k] = ids[j]; ids[j] = t; }
    } else if (act === 'ladder-by-hc') {
      // Lowest handicap (the strongest player) at the top; players with none go last.
      var h = current.handicaps;
      var at = {};
      ids.forEach(function (x, n) { at[x] = n; });
      ids.sort(function (a, b) {
        var ha = h[a] != null ? h[a] : Infinity, hb = h[b] != null ? h[b] : Infinity;
        return ha - hb || at[a] - at[b];
      });
    } else return;
    redrawLadderPlayers();
    var same = document.querySelector('#comp-panel-players [data-player="' + id + '"] [data-act="' + act + '"]');
    if (same && !same.disabled) same.focus();
  }

  function playersSection() {
    var c = current.comp;
    if (League.isLadder(c)) return ladderPlayersSection();
    var bracket = League.isBracket(c);
    var hint = bracket
      ? 'Tick who is in the draw. Seeds are optional: seeded players are kept apart and get any byes first.'
      : current.groups.length > 1 ? 'Choose each player\'s group.' : 'Tick who plays in this league.';
    return '<section class="section card manage__players">' +
      '<div class="manage__head"><h2>Players <span class="muted small js-roster-count">' + current.roster.length + ' in</span></h2></div>' +
      '<p class="muted small">' + esc(hint) + (c.fixtureCount ? ' Players who already have fixtures can\'t be taken out.' : '') + '</p>' +
      '<label class="filter-bar__item filter-bar__item--grow"><span>Find</span><input type="search" class="field__input js-roster-search" placeholder="Name" autocomplete="off" data-help="comps.rosterSearch"></label>' +
      rosterRows() + '</section>';
  }

  /** The Fixtures tab's generate controls: make, make again, delete all, paste (leagues). */
  function fixtureControls() {
    var c = current.comp;
    var body;
    if (!c.fixtureCount) {
      body = '<p>No fixtures yet. When the players are in, generate them: ' +
        (League.isBracket(c)
          ? (c.competitionType === 'knockout' ? 'a knockout draw' : 'a double-elimination draw (winners and losers sides)') + ', with byes if the numbers aren\'t a power of two.'
          : 'every player in a group meets every other, week by week (one player rests each week when a group has an odd number).') + '</p>' +
        (League.isBracket(c) ? '' : '<label class="check"><input type="checkbox" class="js-double" data-help="comps.doubleRoundRobin"> Each pair plays twice</label>') +
        '<p><button type="button" class="btn btn--save" data-act="generate" data-help="comps.generate">Generate fixtures</button></p>';
    } else if (!c.playedCount) {
      body = '<p>' + c.fixtureCount + ' fixtures, none played yet. If the players have changed, generate them again.</p>' +
        (League.isBracket(c) ? '' : '<label class="check"><input type="checkbox" class="js-double" data-help="comps.doubleRoundRobin"> Each pair plays twice</label>') +
        '<p class="btn-row"><button type="button" class="btn" data-act="generate" data-help="comps.regenerate">Generate again</button>' +
        '<button type="button" class="btn btn--quiet" data-act="fixtures-delete" data-help="comps.deleteFixtures">Delete all fixtures</button></p>';
    } else {
      body = '<p>' + c.playedCount + ' of ' + c.fixtureCount + ' matches played. Fixtures can\'t be generated again once there are results; tap a match below to change it.</p>';
    }
    if (!League.isBracket(c)) {
      body += '<p class="muted small">Have a fixture list already? <button type="button" class="btn btn--small" data-act="fixtures-paste" data-help="comps.pasteFixtures">Paste fixtures</button></p>';
    }
    return body;
  }

  /** The Fixtures tab: the generate controls, then every match (FixtureAdmin, mounted by mountFixtureAdmin). */
  function fixturesSection() {
    return '<section class="section card manage__fixtures"><h2>Fixtures</h2>' +
      '<div class="js-fx-controls">' + fixtureControls() + '</div>' +
      '<div class="fx-admin js-fx-admin"></div></section>';
  }

  /** Lists the matches on the Fixtures tab; a change there updates the counts above it. */
  function mountFixtureAdmin() {
    var box = document.querySelector('#comp-manage-view .js-fx-admin');
    if (!box) return;
    var id = current.comp.compId;
    FixtureAdmin.mount(box, {
      club: club,
      compId: id,
      onChanged: function () {
        return loadComps().then(function () {
          if (!current || current.comp.compId !== id) return;
          current.comp = find(id) || current.comp;
          var ctl = document.querySelector('#comp-manage-view .js-fx-controls');
          if (ctl) ctl.innerHTML = fixtureControls();
        });
      }
    });
  }

  /** A knockout stage's manage view: which league it belongs to. */
  function parentLine(c) {
    var parent = c.parentCompId && find(c.parentCompId);
    if (!parent) return '';
    return '<p class="muted small">Knockout stage of <a href="#" data-act="stage-open" data-comp-id="' + esc(parent.compId) + '" data-help="comps.stageParent">' + esc(parent.name) + '</a></p>';
  }

  /** A league's manage view: its knockout stages, and Add knockout stage. */
  function stagesSection() {
    var c = current.comp;
    if (League.isBracket(c)) return '';
    var stages = liveStages(c);
    return '<section class="section card manage__stages" data-help="comps.stages">' +
      '<div class="manage__head"><h2>Knockout stage</h2>' +
      '<button type="button" class="btn btn--small" data-act="stage-add" data-help="comps.stageAdd">Add knockout stage</button></div>' +
      (stages.length
        ? '<ul class="admin-rows">' + stages.map(function (k) {
            var total = k.matchCount != null ? k.matchCount : k.fixtureCount;
            return '<li class="admin-row"><div class="admin-row__main"><span class="admin-row__name">' + esc(k.name) + '</span>' +
              '<span class="admin-row__meta">' + esc(Formatters.compTypeLabel(k.competitionType)) + ' · ' + k.playerCount + ' player' + (k.playerCount === 1 ? '' : 's') +
              ' · ' + (k.fixtureCount ? k.playedCount + ' of ' + total + ' matches played' : 'no fixtures yet') + '</span></div>' +
              '<div class="admin-row__actions"><button type="button" class="btn btn--small btn--primary" data-act="stage-open" data-comp-id="' + esc(k.compId) + '" data-help="comps.manage">Manage</button></div></li>';
          }).join('') + '</ul>'
        : '<p class="muted small">A knockout that follows this league, for example for the top players. It shows with the league on Home, Standings and Fixtures, and Fixtures opens it once every league match is played.</p>') +
      '</section>';
  }

  /** New knockout linked to the current league, with the league's game, match length and handicap setting. */
  function addStage() {
    var c = current.comp;
    openEdit(null, {
      name: c.name + ' Knockout',
      competitionType: 'knockout',
      gameType: c.gameType,
      bestOf: c.bestOf,
      useHandicaps: c.useHandicaps,
      isCurrent: c.isCurrent,
      parentCompId: c.compId
    });
  }

  /* ---------- tabs (feedback-2026-12-16 item 3) ---------- */

  var TABS = [
    { id: 'general', label: 'General' },
    { id: 'players', label: 'Players' },
    { id: 'fixtures', label: 'Fixtures' }
  ];

  /** The open competition's tabs: a ladder has no Fixtures tab. */
  function tabsOf(c) {
    return TABS.filter(function (t) { return !(t.id === 'fixtures' && League.isLadder(c)); });
  }
  var tab = 'general';      // the manage view's open tab, kept in the address as &tab= (not for General)
  var rosterDirty = false;
  var rosterOrder = null;   // { compId, ids }: the Players tab's row order, set when the competition is opened  // roster ticks, groups or seeds changed and not saved yet

  function tabFromQuery() {
    var t = new URLSearchParams(window.location.search).get('tab') || '';
    return TABS.some(function (x) { return x.id === t; }) ? t : 'general';
  }

  function setTabInQuery(t) {
    var q = new URLSearchParams(window.location.search);
    if (t && t !== 'general') q.set('tab', t);
    else q.delete('tab');
    var s = q.toString();
    window.history.replaceState(null, '', window.location.pathname + (s ? '?' + s : '') + window.location.hash);
  }

  function tabsBar() {
    return '<div class="comp-tabs" role="tablist" aria-label="Competition" data-help="comps.tabs">' + tabsOf(current.comp).map(function (t) {
      var on = t.id === tab;
      return '<button type="button" class="comp-tab' + (on ? ' is-active' : '') + '" role="tab" id="comp-tab-' + t.id + '"' +
        ' aria-selected="' + on + '" aria-controls="comp-panel-' + t.id + '" tabindex="' + (on ? '0' : '-1') + '"' +
        ' data-tab="' + t.id + '" data-help="comps.tab' + t.label + '">' + esc(t.label) + '</button>';
    }).join('') + '</div>';
  }

  function panel(id, html) {
    return '<div class="comp-panel" role="tabpanel" id="comp-panel-' + id + '" aria-labelledby="comp-tab-' + id + '"' +
      (id === tab ? '' : ' hidden') + '>' + html + '</div>';
  }

  /** Shows a tab. Panels stay in the page, so unsaved player ticks survive a switch. */
  function showTab(t, focus) {
    tab = t;
    setTabInQuery(t);
    var view = document.getElementById('comp-manage-view');
    Array.prototype.forEach.call(view.querySelectorAll('.comp-tab'), function (b) {
      var on = b.getAttribute('data-tab') === t;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    Array.prototype.forEach.call(view.querySelectorAll('.comp-panel'), function (p) {
      p.hidden = p.id !== 'comp-panel-' + t;
    });
  }

  function onTabKey(ev) {
    var b = ev.target.closest && ev.target.closest('.comp-tab');
    if (!b) return;
    var tabs = tabsOf(current && current.comp);
    var i = tabs.map(function (x) { return x.id; }).indexOf(b.getAttribute('data-tab'));
    var next = ev.key === 'ArrowRight' ? i + 1 : ev.key === 'ArrowLeft' ? i - 1 : ev.key === 'Home' ? 0 : ev.key === 'End' ? tabs.length - 1 : null;
    if (next === null) return;
    ev.preventDefault();
    showTab(tabs[(next + tabs.length) % tabs.length].id, true);
  }

  /** General: the competition's settings (everything the Edit dialog had apart from the name), then a league's knockout stage. */
  function generalSection() {
    var c = current.comp;
    return parentLine(c) +
      '<section class="section card manage__general"><form class="comp-form js-general-form" novalidate>' + compFieldsHtml(c, c) + '</form></section>' +
      stagesSection();
  }

  var generalDirty = false;

  /** Is the name box open with a new name in it? */
  function renamed() {
    var input = document.querySelector('#comp-manage-view .js-comp-title input');
    return !!input && input.value.trim() !== current.comp.name;
  }

  function anyUnsaved() { return generalDirty || rosterDirty || renamed(); }

  /** The one Save button (beside Delete) lights up once any tab, or the name, has a change. */
  function updateSave() {
    var save = document.querySelector('#comp-manage-view .js-save-all');
    if (save) save.disabled = !anyUnsaved();
  }

  function wireGeneral() {
    var form = document.querySelector('#comp-manage-view .js-general-form');
    if (!form) return;
    wireCompForm(form);
    var mark = function () { generalDirty = true; updateSave(); };
    form.addEventListener('input', mark);
    form.addEventListener('change', mark);
    form.addEventListener('submit', function (ev) { ev.preventDefault(); saveAll(); });
  }

  /**
   * Save, beside Delete: saves every tab at once (feedback 2026-12-17): the name if it is being
   * edited, the General settings, then the Players tab. The Fixtures tab saves each change as it is made.
   */
  function saveAll() {
    var view = document.getElementById('comp-manage-view');
    var save = view.querySelector('.js-save-all');
    var c = current.comp;
    var input = view.querySelector('.js-comp-title input');
    var name = input ? input.value.trim() : c.name;
    if (!name) { BriefMessage.show('Enter a name.', input, { durationMs: 1600 }); return; }
    var work = Promise.resolve();
    try {
      if (generalDirty || name !== c.name) {
        var form = view.querySelector('.js-general-form');
        var payload = generalDirty ? readCompPayload(form.elements, name) : savedPayload(c, name);
        payload.compId = c.compId;
        if (generalDirty && form.elements.competitionType.disabled) payload.competitionType = c.competitionType;
        work = work.then(function () { return ApiClient.post('upsertCompetition', payload); });
      }
      if (rosterDirty) {
        var steps = rosterSteps(view);
        work = work.then(steps);
      }
    } catch (err) { fail(err); return; }
    if (save) save.disabled = true;
    // On an error the changes stay on screen to fix and save again (saving one twice does no harm).
    WorkingIndicator.withWorking(work, 'Saving…')
      .then(function () { brief('Saved', save); return refreshManage(); },
        function (err) { fail(err); updateSave(); });
  }

  function renderManage() {
    var c = current.comp;
    var view = document.getElementById('comp-manage-view');
    rosterDirty = false;
    generalDirty = false;
    ladderDraft = null;
    view.innerHTML =
      '<p class="back-link"><a href="#" data-act="back" data-help="comps.back">&larr; All competitions</a></p>' +
      '<div class="page-head"><h1 class="js-comp-title">' + titleHtml(c) + '</h1>' +
      '<div class="page-head__actions page-head__actions--manage">' +
      '<button type="button" class="btn btn--small" data-act="edit" data-help="comps.edit">Edit</button>' +
      '<button type="button" class="btn btn--small" data-act="archive" data-help="comps.archive">Archive</button>' +
      '<button type="button" class="btn btn--small btn--quiet" data-act="delete" data-help="comps.delete">Delete</button>' +
      '<button type="button" class="btn btn--small btn--save js-save-all" data-act="save-all" disabled data-help="comps.saveAll">Save</button>' +
      '</div></div>' +
      tabsBar() +
      panel('general', generalSection()) +
      panel('players', groupsSection() + playersSection()) +
      (League.isLadder(c) ? '' : panel('fixtures', fixturesSection()));
    wireGeneral();
    mountFixtureAdmin();
  }

  /* ---------- manage actions ---------- */

  function nextGroupId() {
    var used = {};
    current.groups.forEach(function (g) { used[g.groupId] = true; });
    for (var i = 0; i < 26; i++) {
      var id = String.fromCharCode(65 + i);
      if (!used[id]) return id;
    }
    return 'G' + (current.groups.length + 1);
  }

  function openGroup(g) {
    var isNew = !g;
    var newId = isNew ? nextGroupId() : g.groupId;
    AccountSession.openDialog({
      title: isNew ? 'Add group' : 'Rename group',
      body: '<label class="field"><span class="field__label">Name</span><input class="field__input" name="name" maxlength="60" value="' + esc(isNew ? 'Group ' + newId : g.name) + '" data-help="comps.groupName"></label>',
      submitLabel: isNew ? 'Add' : 'Save',
      onSubmit: function (fm) {
        var name = fm.elements.name.value.trim();
        if (!name) throw new Error('Enter a name.');
        return ApiClient.post('upsertCompetitionGroup', {
          compId: current.comp.compId,
          groupId: isNew ? '' : g.groupId,
          newGroupId: newId,
          name: name,
          displayOrder: isNew ? current.groups.length + 1 : g.displayOrder
        }).then(function () {
          AccountSession.closeDialog();
          brief(isNew ? 'Group added' : 'Saved');
          return refreshManage();
        });
      }
    });
  }

  function deleteGroup(g) {
    ConfirmDialog.show({
      title: 'Delete ' + g.name + '?',
      message: 'Only an empty group can be deleted: move its players to another group first.',
      confirmLabel: 'Delete',
      danger: true
    }).then(function (yes) {
      if (!yes) return;
      WorkingIndicator.withWorking(ApiClient.post('deleteCompetitionGroup', { compId: current.comp.compId, groupId: g.groupId }), 'Deleting…')
        .then(function () { brief('Group deleted'); return refreshManage(); })
        .catch(fail);
    });
  }

  /** Read the roster form: { groupId: [playerIds] } plus seeds for a knockout. */
  function readRoster(view) {
    var bracket = League.isBracket(current.comp);
    var byGroup = {};
    var seeds = {};
    var groupIds = bracket ? ['ko'] : current.groups.map(function (g) { return g.groupId; });
    groupIds.forEach(function (id) { byGroup[id] = []; });
    Array.prototype.forEach.call(view.querySelectorAll('.roster__row'), function (row) {
      var id = row.getAttribute('data-player');
      var tick = row.querySelector('.js-in');
      var sel = row.querySelector('.js-group');
      var gid = '';
      if (sel) gid = sel.value;
      else if (tick && tick.checked) gid = bracket ? 'ko' : tick.value;
      if (gid && byGroup[gid]) byGroup[gid].push(id);
      var seed = row.querySelector('.js-seed');
      if (seed && tick && tick.checked) seeds[id] = seed.value.trim();
    });
    return { byGroup: byGroup, seeds: seeds };
  }

  /** The Players tab's changes as a function that saves them (throws first if a seed is wrong). */
  function rosterSteps(view) {
    var compId = current.comp.compId;
    if (League.isLadder(current.comp)) {
      var order = ladderIds().slice();
      return function () { return ApiClient.post('setLadderOrder', { compId: compId, playerIds: order }); };
    }
    var form = readRoster(view);
    var seedErr = Object.keys(form.seeds).some(function (id) {
      var v = form.seeds[id];
      return v !== '' && !(Number.isInteger(Number(v)) && Number(v) >= 1);
    });
    if (seedErr) throw new Error('Seeds are whole numbers from 1.');
    var before = {};
    current.roster.forEach(function (r) { before[r.playerId] = r; });
    return function () {
      // One call per group; a player moved between groups is simply re-filed by the second call.
      var work = Object.keys(form.byGroup).reduce(function (p, gid) {
        return p.then(function () {
          return ApiClient.post('setGroupRoster', { compId: compId, groupId: gid, playerIds: form.byGroup[gid] });
        });
      }, Promise.resolve());
      Object.keys(form.seeds).forEach(function (id) {
        var now = form.seeds[id] === '' ? '' : Number(form.seeds[id]);
        var was = before[id] && before[id].seed ? before[id].seed : '';
        if (now === was) return;
        work = work.then(function () {
          return ApiClient.post('setCompetitionPlayer', { compId: compId, playerId: id, groupId: 'ko', seed: now });
        });
      });
      return work;
    };
  }

  function generate(btn, view) {
    var c = current.comp;
    var again = c.fixtureCount > 0;
    var dbl = view.querySelector('.js-double');
    var run = function () {
      WorkingIndicator.withWorking(ApiClient.post('generateFixtures', {
        compId: c.compId, regenerate: again, doubleRoundRobin: !!(dbl && dbl.checked)
      }), 'Making fixtures…')
        .then(function (res) { brief(res.created + ' fixtures made', btn); return refreshManage(); })
        .catch(fail);
    };
    var go = function () {
      if (!again) return run();
      ConfirmDialog.show({
        title: 'Generate the fixtures again?',
        message: 'The ' + c.fixtureCount + ' fixtures there now are replaced, with any dates you set.',
        confirmLabel: 'Generate again'
      }).then(function (yes) { if (yes) run(); });
    };
    // The Players tab may have changes that aren't saved: the fixtures use the players as saved.
    if (!anyUnsaved()) return go();
    ConfirmDialog.show({
      title: rosterDirty ? 'Players not saved' : 'Changes not saved',
      message: (rosterDirty
        ? 'You changed who plays on the Players tab but didn\'t save it. The fixtures use the players as last saved'
        : 'You have changes that aren\'t saved. The fixtures use the competition as last saved') +
        ', and making them reloads the page, so those changes are lost. Press Save first to keep them.',
      confirmLabel: 'Make fixtures anyway'
    }).then(function (yes) { if (yes) go(); });
  }

  function deleteFixtures(btn) {
    var c = current.comp;
    ConfirmDialog.show({
      title: 'Delete all ' + c.fixtureCount + ' fixtures?',
      message: 'The players stay in the competition.',
      confirmLabel: 'Delete them',
      danger: true
    }).then(function (yes) {
      if (!yes) return;
      WorkingIndicator.withWorking(ApiClient.post('deleteAllFixtures', { compId: c.compId }), 'Deleting…')
        .then(function () { brief('Fixtures deleted', btn); return refreshManage(); })
        .catch(fail);
    });
  }

  /** "31/01/2027" or "2027-01-31" to "2027-01-31"; anything else is passed on for the server to reject. */
  function isoDate(text) {
    var t = String(text || '').trim();
    var m = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
    return t;
  }

  /** Lines of "week, player, opponent, date, group" (commas or tabs; date and group optional). */
  function parseFixtureLines(text) {
    var rows = [];
    var errors = [];
    String(text || '').split(/\r?\n/).forEach(function (line, i) {
      if (!line.trim()) return;
      var cells = line.split(line.indexOf('\t') !== -1 ? '\t' : ',').map(function (c) { return c.trim(); });
      var cells = line.split(line.indexOf('	') !== -1 ? '	' : ',').map(function (c) { return c.trim(); });
      if (cells.length < 3 || !cells[0] || !cells[1] || !cells[2]) {
        errors.push('Line ' + (i + 1) + ': needs a week, a player and an opponent');
        return;
      }
      rows.push({ roundLabel: cells[0], playerA: cells[1], playerB: cells[2], matchDate: isoDate(cells[3]), groupId: cells[4] || '' });
    });
    return { rows: rows, errors: errors };
  }

  function openPasteFixtures() {
    var c = current.comp;
    var many = current.groups.length > 1;
    AccountSession.openDialog({
      title: 'Paste fixtures',
      className: 'account-dialog__card--wide',
      body:
        '<p class="account-dialog__hint">One match per line: <strong>week, player, opponent, date</strong>' + (many ? ', <strong>group</strong>' : '') +
        '. Separate with commas or tabs (a spreadsheet copy works). The date is optional (31/01/2027 or 2027-01-31). Leave out weeks off: whoever has no match that week sits out.Names must match the names on the Players page.</p>' +
        '<label class="field"><span class="field__label">Fixtures</span><textarea class="field__input bulk-fixtures" name="lines" rows="12" spellcheck="false" placeholder="1, Pat Byrne, Joe Swail, 06/01/2027' + (many ? ', ' + esc(current.groups[0].name) : '') + '" data-help="comps.pasteLines"></textarea></label>' +
        '<p class="field__hint">They are added to any fixtures already there. If any line is wrong, nothing is added and the problems are listed.</p>',
      submitLabel: 'Add fixtures',
      onSubmit: function (fm) {
        var parsed = parseFixtureLines(fm.elements.lines.value);
        if (parsed.errors.length) throw new Error(parsed.errors.slice(0, 6).join('. '));
        if (!parsed.rows.length) throw new Error('Paste at least one line.');
        return ApiClient.post('bulkAddFixtures', { compId: c.compId, rows: parsed.rows }).then(function (res) {
          AccountSession.closeDialog();
          brief((res.created || parsed.rows.length) + ' fixtures added');
          return refreshManage();
        });
      }
    });
  }

  function onManageClick(ev) {
    var tabBtn = ev.target.closest('.comp-tab');
    if (tabBtn && current) { showTab(tabBtn.getAttribute('data-tab')); return; }
    var btn = ev.target.closest('[data-act]');
    if (!btn || !current) return;
    var act = btn.getAttribute('data-act');
    var view = document.getElementById('comp-manage-view');
    var groupRow = btn.closest('[data-group]');
    var g = groupRow && current.groups.filter(function (x) { return x.groupId === groupRow.getAttribute('data-group'); })[0];
    if (act === 'back') { ev.preventDefault(); leaveManage(); }
    else if (act === 'save-all') saveAll();
    else if (act === 'edit') startRename();
    else if (act === 'rename-cancel') cancelRename();
    else if (act === 'archive') confirmArchive(current.comp);
    else if (act === 'delete') confirmDelete(current.comp);
    else if (act === 'group-add') openGroup(null);
    else if (act === 'group-rename' && g) openGroup(g);
    else if (act === 'group-delete' && g) deleteGroup(g);
    else if (act === 'generate') generate(btn, view);
    else if (act === 'fixtures-delete') deleteFixtures(btn);
    else if (act === 'fixtures-paste') openPasteFixtures();
    else if (act === 'stage-add') addStage();
    else if (/^ladder-/.test(act)) ladderAction(act, btn);
    else if (act === 'stage-open') { ev.preventDefault(); showManage(btn.getAttribute('data-comp-id')); }
  }

  function onManageInput(ev) {
    var view = document.getElementById('comp-manage-view');
    if (ev.target.classList.contains('js-roster-search')) {
      var q = ev.target.value.trim().toLowerCase();
      Array.prototype.forEach.call(view.querySelectorAll('.roster__row'), function (row) {
        row.hidden = !!q && row.getAttribute('data-name').indexOf(q) === -1;
      });
      return;
    }
    if (ev.target.classList.contains('comp-rename__input')) { updateSave(); return; }
    if (ev.target.classList.contains('js-seed')) { rosterDirty = true; updateSave(); return; }
    if (ev.target.classList.contains('js-in') || ev.target.classList.contains('js-group')) {
      rosterDirty = true;
      updateSave();
      var n = 0;
      Array.prototype.forEach.call(view.querySelectorAll('.roster__row'), function (row) {
        var t = row.querySelector('.js-in');
        var s = row.querySelector('.js-group');
        if ((t && t.checked) || (s && s.value)) n++;
      });
      var count = view.querySelector('.js-roster-count');
      if (count) count.textContent = n + ' in (not saved)';
    }
  }

  /* ---------- start ---------- */

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      return AccountSession.gatePage({ role: 'clubAdmin', content: '#page-content' }).then(function (ok) {
        if (!ok) return;
        document.getElementById('comp-new').addEventListener('click', function () { openEdit(null); });
        document.getElementById('show-archived').addEventListener('change', renderList);
        document.getElementById('comp-list').addEventListener('click', function (ev) {
          var btn = ev.target.closest('button[data-act]');
          if (!btn) return;
          var c = find(btn.closest('[data-comp]').getAttribute('data-comp'));
          if (!c) return;
          if (btn.getAttribute('data-act') === 'manage') showManage(c.compId);
          else if (btn.getAttribute('data-act') === 'move-up') moveComp(c, 'up', btn);
          else if (btn.getAttribute('data-act') === 'move-down') moveComp(c, 'down', btn);
          else if (btn.getAttribute('data-act') === 'restore') setArchived(c, false);
        });
        var view = document.getElementById('comp-manage-view');
        view.addEventListener('click', onManageClick);
        view.addEventListener('input', onManageInput);
        view.addEventListener('change', onManageInput);
        view.addEventListener('keydown', onTabKey);
        return loadComps().then(function () {
          var wanted = League.compFromQuery();
          var c = wanted && find(wanted);
          if (c && !c.archived) return showManage(c.compId, tabFromQuery());
          showList();
        });
      }).catch(function (err) {
        document.getElementById('comp-list').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
    });
  }

  return { init: init };
})();
