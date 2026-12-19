/**
 * FixtureAdmin (club admin): a competition's fixtures on the Competitions page's Fixtures tab
 * (feedback-2026-12-16 item 4; this replaces the Manage fixtures page). Every match grouped by
 * round; tapping a match's v (or score) opens its edit dialog: date, time, best of, and for a
 * league the week and players; delete; Stop arranging for Find a time. Add a league fixture by
 * hand (players with no match that week first), put back a draw match the draw waits on (Add match,
 * feedback-2026-12-16 item 6), and add or edit playoff matches (CP-n) in a knockout or double elimination. For a draw, a
 * notice says when it doesn't add up with the players ticked for it (drawProblems). Results are
 * entered on Fixtures, not here.
 *
 *   var admin = FixtureAdmin.mount(element, { club, compId, onChanged });
 *   admin.reload();
 * onChanged() runs after a fixture is added, changed or deleted (the page updates its counts).
 */
var FixtureAdmin = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;

  /**
   * What doesn't add up in a draw, as sentences: a player ticked for it who is in no match; a
   * player placed straight into more than one draw match (winners filled in later rounds, playoff
   * matches and byes don't count: a bye's player is put straight into the next round, which is
   * normal, feedback-2026-12-16 item 2); a player placed in a match who isn't ticked for it.
   */
  function drawProblems(fixtures, players) {
    var names = {};
    var ticked = {};
    players.forEach(function (p) { names[p.playerId] = p.playerName; ticked[p.playerId] = true; });
    var seen = {};
    var placed = {};
    var outsiders = {};
    fixtures.forEach(function (f) {
      var playoff = /^CP-/i.test(f.roundLabel || '');
      var bye = f.isBye || f.slotA === 'bye' || f.slotB === 'bye';
      [['a', f.playerAId, f.slotA, f.playerAName], ['b', f.playerBId, f.slotB, f.playerBName]].forEach(function (s) {
        var pid = s[1];
        if (!pid) return;
        seen[pid] = true;
        if (s[2]) return; // filled from an earlier match's winner or loser
        if (!ticked[pid]) outsiders[pid] = s[3] || pid;
        if (!playoff && !bye) placed[pid] = (placed[pid] || 0) + 1;
      });
    });
    var out = [];
    var missing = players.filter(function (p) { return !seen[p.playerId]; }).map(function (p) { return p.playerName; });
    if (missing.length) out.push(missing.join(', ') + (missing.length === 1 ? ' is' : ' are') + ' ticked for the draw but in no match');
    var twice = Object.keys(placed).filter(function (pid) { return placed[pid] > 1; }).map(function (pid) { return names[pid] || pid; });
    if (twice.length) out.push(twice.join(', ') + (twice.length === 1 ? ' is' : ' are') + ' placed in more than one match');
    var extra = Object.keys(outsiders).map(function (pid) { return outsiders[pid]; });
    if (extra.length) out.push(extra.join(', ') + (extra.length === 1 ? ' is' : ' are') + ' in a match but not ticked for the draw');
    return out;
  }

  function bestOfOptions(selected) {
    var out = '';
    for (var n = 1; n <= 25; n += 2) out += '<option value="' + n + '"' + (n === selected ? ' selected' : '') + '>' + n + '</option>';
    return out;
  }

  function playerOptions(list, selected) {
    return '<option value="">Choose…</option>' + list.map(function (p) {
      return '<option value="' + esc(p.playerId) + '"' + (p.playerId === selected ? ' selected' : '') + '>' + esc(p.playerName) + '</option>';
    }).join('');
  }

  function mount(root, opts) {
    var club = opts.club;
    var data = null;        // getFixtures response
    var roster = null;      // the competition's players, for the dialogs and the draw check
    var dismissedCheck = ''; // the draw-check text the admin dismissed; shown again when it changes

    root.innerHTML =
      '<div class="fx-admin__bar">' +
      '<button type="button" class="btn btn--small btn--primary js-fx-add-draw" hidden data-help="fixtures.addDraw">Add match</button>' +
      '<button type="button" class="btn btn--small btn--primary js-fx-add" hidden data-help="fixtures.add">Add fixture</button></div>' +
      '<div class="notice notice--warn draw-check js-draw-check" hidden data-help="fixtures.drawCheck">' +
      '<p class="draw-check__text"></p>' +
      '<button type="button" class="btn btn--small btn--quiet js-draw-dismiss" data-help="fixtures.drawCheckDismiss">Dismiss</button></div>' +
      '<div class="js-fx-list"><p class="muted">Loading&hellip;</p></div>';
    var addBtn = root.querySelector('.js-fx-add');
    var addDrawBtn = root.querySelector('.js-fx-add-draw');
    var checkBox = root.querySelector('.js-draw-check');
    var list = root.querySelector('.js-fx-list');

    function find(fixtureId) {
      return (data.fixtures || []).filter(function (f) { return f.fixtureId === fixtureId; })[0] || null;
    }

    /* ---------- render ---------- */

    function render() {
      var comp = data.competition;
      var all = data.fixtures || [];
      var bracket = League.isBracket(comp);
      // A league can start from a hand-made fixture; a playoff needs a draw to hang from.
      addBtn.hidden = bracket && !all.length;
      addBtn.textContent = bracket ? 'Add playoff match' : 'Add fixture';
      addBtn.setAttribute('data-help', bracket ? 'fixtures.addPlayoff' : 'fixtures.add');
      addBtn.classList.toggle('btn--primary', !bracket);
      // A draw with empty places (a deleted match): put one back (feedback-2026-12-16 item 6).
      addDrawBtn.hidden = !bracket || !emptyPlaces().length;
      if (!all.length) { list.innerHTML = ''; return; }
      var groupNames = {};
      (data.groups || []).forEach(function (g) { groupNames[g.groupId] = g.name; });
      var manyGroups = !bracket && (data.groups || []).length > 1;
      list.innerHTML = League.byRound(League.visibleFixtures(all), comp.competitionType).map(function (r) {
        var key = r.side === 'playoff' ? '' : (r.key === 'GF-R' ? 'GF' : r.key);
        var roundBo = key ? roundDefault(key) : 0;
        return '<section class="round"' + (key ? ' data-round-key="' + esc(key) + '"' : '') + '>' +
          '<div class="round__head"><h3 class="round__title">' + esc(r.title) + ' <span class="round__count">' + r.fixtures.length + ' match' + (r.fixtures.length === 1 ? '' : 'es') + '</span></h3>' +
          (key ? roundBestOfSelect(key, r.title) : '') + '</div>' +
          '<ul class="fx-list">' + r.fixtures.map(function (f) {
            var own = roundBo && f.bestOf && f.bestOf !== roundBo ? League.bestOfText(f.bestOf, comp.gameType) : '';
            return League.fixtureRow(f, { club: club, editTap: true, swapTap: true, compType: comp.competitionType, handicaps: data.handicaps, groupName: manyGroups ? groupNames[f.groupId] : '', extraMeta: own });
          }).join('') + '</ul></section>';
      }).join('');
    }

    /* ---------- best of per round (feedback-2026-12-16 item 7) ---------- */

    /** The best of a round's new matches get: the round's own, else the competition's. */
    function roundDefault(key) {
      var comp = data.competition;
      var v = key ? Number((comp.roundBestOf || {})[key]) : 0;
      return v > 0 ? v : comp.bestOf;
    }

    /** The key a fixture's round keeps its best of under, as the server does (bestOfKey in engine.ts). */
    function keyOf(f) {
      var r = League.roundOf(f, data.competition.competitionType);
      if (r.side === 'playoff') return '';
      return r.key === 'GF-R' ? 'GF' : r.key;
    }

    function roundBestOfSelect(key, title) {
      var comp = data.competition;
      var own = Number((comp.roundBestOf || {})[key]) > 0;
      var cur = roundDefault(key);
      var out = '';
      for (var n = 1; n <= 25; n += 2) {
        out += '<option value="' + n + '"' + (n === cur ? ' selected' : '') + '>' + n + '</option>';
      }
      return '<label class="round__bestof' + (own ? ' is-own' : '') + '" data-help="fixtures.roundBestOf"' +
        ' title="' + esc(own ? 'Set for this round' : 'As the competition (best of ' + comp.bestOf + ')') + '">' +
        '<span class="round__bestof-label" aria-hidden="true">Best of</span>' +
        '<select class="round__bestof-select js-round-bestof" aria-label="' + esc('Best of for ' + title) + '">' + out + '</select></label>';
    }

    function setRoundBestOf(sel) {
      var comp = data.competition;
      var key = sel.closest('[data-round-key]').getAttribute('data-round-key');
      var n = Number(sel.value);
      sel.disabled = true;
      WorkingIndicator.withWorking(ApiClient.post('setRoundBestOf', { compId: comp.compId, roundKey: key, bestOf: n === comp.bestOf ? '' : n }), 'Saving…')
        .then(function (res) {
          BriefMessage.show(res && res.changed ? res.changed + ' match' + (res.changed === 1 ? '' : 'es') + ' changed' : 'Saved', sel, { durationMs: 1400 });
          return changed();
        })
        .catch(function (err) {
          BriefMessage.show(err.message, sel, { durationMs: 2600 });
          sel.disabled = false;
          sel.value = String(roundDefault(key));
        });
    }

    function renderDrawCheck() {
      var comp = data && data.competition;
      if (!comp || !League.isBracket(comp) || !(data.fixtures || []).length) { checkBox.hidden = true; return; }
      loadRoster().then(function (players) {
        var problems = drawProblems(data.fixtures || [], players);
        // A place later matches wait on but with no match, e.g. after one was deleted (feedback 2026-12-17).
        var type = comp.competitionType;
        emptyPlaces().forEach(function (p) {
          problems.push(League.matchTitle({ roundLabel: p.code, stage: 'knockout', compId: comp.compId }, type) + ' (' + p.code + ') has no match, but ' +
            p.feeds.join(', ') + (p.feeds.length === 1 ? ' waits' : ' wait') + ' for it: use Add match to put it back');
        });
        var text = problems.length ? 'This draw doesn\'t add up: ' + problems.join('; ') + '.' : '';
        checkBox.querySelector('.draw-check__text').textContent = text;
        checkBox.hidden = !text || text === dismissedCheck;
      }).catch(function () { checkBox.hidden = true; });
    }

    function load() {
      roster = null;
      return ApiClient.get('getFixtures', { comp: opts.compId })
        .then(function (res) {
          data = res;
          render();
          renderDrawCheck();
        })
        .catch(function (err) {
          list.innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
        });
    }

    /** After a change: the list again, and the page's counts. */
    function changed() {
      return load().then(function () { if (opts.onChanged) opts.onChanged(); });
    }

    function loadRoster() {
      if (roster) return Promise.resolve(roster);
      return ApiClient.get('getPlayers', { comp: opts.compId }).then(function (res) {
        roster = res.players || [];
        return roster;
      });
    }

    /* ---------- add, edit, delete a fixture ---------- */

    /** Delete a fixture after a danger confirm; shared by the dialogs. */
    function confirmDeleteFixture(x, title, done) {
      ConfirmDialog.show({ title: title, message: 'This can\'t be undone.', confirmLabel: 'Delete', danger: true })
        .then(function (yes) {
          if (!yes) return;
          WorkingIndicator.withWorking(ApiClient.post('deleteFixture', { fixtureId: x.fixtureId }), 'Deleting…')
            .then(function () {
              AccountSession.closeDialog();
              BriefMessage.show(done, document.body, { durationMs: 1200 });
              return changed();
            })
            .catch(function (err) { AccountSession.showDialogError(err.message); });
        });
    }

    /** The Delete button for a fixture's dialog, or why there is none (feedback 2026-12-17). */
    /** A later match waiting for this one's winner or loser (feedback-2026-12-19 item 4): { code, what } or null. */
    function feedsLater(x) {
      if (!x.roundLabel) return null;
      var wo = 'wo:' + x.roundLabel;
      var lo = 'lo:' + x.roundLabel;
      var hit = null;
      (data.fixtures || []).some(function (o) {
        if (o.fixtureId === x.fixtureId) return false;
        if (o.slotA === wo || o.slotB === wo) hit = { code: o.roundLabel, what: 'winner' };
        else if (o.slotA === lo || o.slotB === lo) hit = { code: o.roundLabel, what: 'loser' };
        return !!hit;
      });
      return hit;
    }

    function deleteFooter(x, label) {
      if (League.hasResult(x)) return '<p class="account-dialog__hint">It has a result, so it can\'t be deleted. Clear the result on the Fixtures page first.</p>';
      var fed = feedsLater(x);
      if (fed) return '<p class="account-dialog__hint">' + esc(fed.code) + ' waits for the ' + fed.what + ' of this match, so it can\'t be deleted.</p>';
      return '<button type="button" class="btn btn--small btn--quiet js-fixture-delete" data-help="fixtures.delete">' + esc(label) + '</button>';
    }

    /** A bye has nothing to edit: its dialog only deletes it (feedback 2026-12-17). */
    function openByeDialog(f) {
      var comp = data.competition;
      var who = f.playerAName || f.playerBName || 'TBC';
      var form = AccountSession.openDialog({
        title: 'Bye',
        body: '<p class="account-dialog__hint">' + esc(League.matchTitle(f, comp.competitionType)) + ': ' + esc(who) + ' has a bye and goes straight through.</p>' +
          '<p class="account-dialog__hint">Deleting the bye takes ' + esc(who) + ' out of the place it gave them in the next round. Add match puts a match back in its place.</p>',
        footer: '<button type="button" class="btn btn--small btn--danger js-fixture-delete" data-help="fixtures.deleteBye">Delete this bye</button>'
      });
      form.querySelector('.js-fixture-delete').addEventListener('click', function () {
        confirmDeleteFixture(f, 'Delete this bye?', 'Bye deleted');
      });
    }

    function openFixtureDialog(f) {
      var comp = data.competition;
      var bracket = League.isBracket(comp);
      if (f && (f.isBye || f.slotA === 'bye' || f.slotB === 'bye')) { openByeDialog(f); return; }
      loadRoster().then(function (players) {
        var isNew = !f;
        var groups = data.groups || [];
        var x = f || { groupId: groups[0] ? groups[0].groupId : '', roundLabel: '', roundName: '', playerAId: '', playerBId: '', matchDate: '', bestOf: comp.bestOf };
        var locked = !isNew && League.hasResult(f);
        var groupPlayers = function (gid) { return players.filter(function (p) { return !gid || p.groupId === gid; }); };
        var body = '';
        if (bracket) {
          body += '<p class="account-dialog__hint">' + esc(League.matchTitle(x, comp.competitionType)) + ': ' + esc(x.playerAName || 'TBC') + ' v ' + esc(x.isBye ? 'Bye' : (x.playerBName || 'TBC')) +
            '. The draw sets who plays; here you can set the date' + (locked ? ' (it has a result, so its best of can\'t change).' : ' and the length of the match.') + '</p>';
        } else {
          if (locked) body += '<p class="account-dialog__hint">This match has a result, so its players, week and best of can\'t change. Clear the result first to change them.</p>';
          body += '<div class="field-row">' +
            (groups.length > 1
              ? '<label class="field"><span class="field__label">Group</span><select class="field__input" name="groupId" data-help="fixtures.fGroup"' + (locked ? ' disabled' : '') + '>' +
                groups.map(function (g) { return '<option value="' + esc(g.groupId) + '"' + (g.groupId === x.groupId ? ' selected' : '') + '>' + esc(g.name) + '</option>'; }).join('') + '</select></label>'
              : '') +
            '<label class="field"><span class="field__label">Week</span><input class="field__input" name="roundLabel" value="' + esc(x.roundLabel) + '" maxlength="20" required data-help="fixtures.fWeek"' + (locked ? ' disabled' : '') + '>' +
            '<span class="field__hint">A week number groups matches under "Week 1", "Week 2" and so on.</span></label>' +
            '<label class="field"><span class="field__label">Player</span><select class="field__input" name="playerAId" data-help="fixtures.fPlayer"' + (locked ? ' disabled' : '') + '></select></label>' +
            '<label class="field"><span class="field__label">Opponent</span><select class="field__input" name="playerBId" data-help="fixtures.fPlayer"' + (locked ? ' disabled' : '') + '></select></label>' +
            '</div>';
        }
        body += '<div class="field-row">' +
          '<label class="field"><span class="field__label">Date</span><input class="field__input" type="date" name="matchDate" value="' + esc(x.matchDate || '') + '" data-help="fixtures.fDate"></label>' +
          '<label class="field"><span class="field__label">Time</span><select class="field__input" name="matchTime" data-help="fixtures.fTime">' + Formatters.hourOptions(x.matchTime || '') + '</select></label>' +
          '<label class="field"><span class="field__label">Best of</span><select class="field__input" name="bestOf" data-help="fixtures.fBestOf"' + (locked ? ' disabled title="It has a result, so its length can\'t change"' : '') + '>' + bestOfOptions(x.bestOf || comp.bestOf) + '</select></label>' +
          '</div>';
        if (locked) body += '<p class="account-dialog__hint">To change the result, use the score on the Fixtures page.</p>';

        // Find a time: the players are arranging this match's time (or have agreed one).
        var sched = !isNew && x.schedule;
        if (sched && sched.status === 'open') {
          body += '<p class="account-dialog__hint">The players are arranging a time with Find a time (' +
            esc((sched.turnPlayerId === x.playerAId ? x.playerAName : x.playerBName) + '\'s turn') + '). ' +
            '<button type="button" class="btn btn--small btn--quiet js-find-cancel" data-help="fixtures.findCancel">Stop arranging</button></p>';
        } else if (sched && sched.status === 'agreed') {
          body += '<p class="account-dialog__hint">The players agreed this date and time with Find a time.</p>';
        }
        var footer = isNew ? '' : deleteFooter(x, 'Delete this fixture');
        var form = AccountSession.openDialog({
          title: isNew ? 'Add fixture' : 'Edit fixture',
          body: body,
          submitLabel: isNew ? 'Add' : 'Save',
          footer: footer,
          onSubmit: function (fm) {
            var el = fm.elements;
            var payload = {
              compId: comp.compId,
              fixtureId: isNew ? '' : x.fixtureId,
              matchDate: el.matchDate.value,
              matchTime: el.matchDate.value ? el.matchTime.value : '',
              bestOf: locked ? x.bestOf : Number(el.bestOf.value),
              roundName: x.roundName || ''
            };
            if (bracket || locked) {
              payload.groupId = x.groupId;
              payload.roundLabel = x.roundLabel;
              payload.playerAId = x.playerAId || '';
              payload.slotA = x.slotA || '';
              payload.playerBId = x.playerBId || '';
              payload.slotB = x.slotB || '';
            } else {
              payload.groupId = el.groupId ? el.groupId.value : x.groupId;
              payload.roundLabel = el.roundLabel.value.trim();
              payload.playerAId = el.playerAId.value;
              payload.playerBId = el.playerBId.value;
              if (!payload.roundLabel) throw new Error('Enter the week.');
              if (!payload.playerAId || !payload.playerBId) throw new Error('Choose both players.');
            }
            return ApiClient.post('upsertFixture', payload).then(function () {
              AccountSession.closeDialog();
              BriefMessage.show(isNew ? 'Fixture added' : 'Saved', document.body, { durationMs: 1200 });
              return changed();
            });
          }
        });

        if (!bracket) {
          // Players with no match in the week typed in come first (feedback-2026-12-16 item 6). No byes in a league.
          var fillPlayers = function () {
            var gid = form.elements.groupId ? form.elements.groupId.value : x.groupId;
            var week = form.elements.roundLabel.value.trim();
            var selA = form.elements.playerAId.value || x.playerAId;
            var selB = form.elements.playerBId.value || x.playerBId;
            var list = groupPlayers(gid);
            var html;
            if (week) {
              var busy = {};
              (data.fixtures || []).forEach(function (o) {
                if (o.fixtureId === x.fixtureId || o.roundLabel !== week || o.groupId !== gid) return;
                if (o.playerAId) busy[o.playerAId] = true;
                if (o.playerBId) busy[o.playerBId] = true;
              });
              var free = list.filter(function (p) { return !busy[p.playerId]; });
              var taken = list.filter(function (p) { return busy[p.playerId]; });
              var label = /^\d+$/.test(week) ? 'week ' + week : week;
              html = function (sel) {
                return '<option value="">Choose…</option>' +
                  (free.length ? '<optgroup label="' + esc('No match in ' + label) + '">' + playerOptions(free, sel).replace(/^<option value="">Choose…<\/option>/, '') + '</optgroup>' : '') +
                  (taken.length ? '<optgroup label="' + esc('Already playing in ' + label) + '">' + playerOptions(taken, sel).replace(/^<option value="">Choose…<\/option>/, '') + '</optgroup>' : '');
              };
            } else {
              html = function (sel) { return playerOptions(list, sel); };
            }
            form.elements.playerAId.innerHTML = html(selA);
            form.elements.playerBId.innerHTML = html(selB);
          };
          fillPlayers();
          if (form.elements.groupId) form.elements.groupId.addEventListener('change', fillPlayers);
          form.elements.roundLabel.addEventListener('change', fillPlayers);
          if (isNew) {
            form.elements.roundLabel.addEventListener('change', function () {
              var wk = form.elements.roundLabel.value.trim();
              if (wk) form.elements.bestOf.value = String(roundDefault(keyOf({ roundLabel: wk, stage: 'group' })));
            });
          }
        }
        var stop = form.querySelector('.js-find-cancel');
        if (stop) {
          stop.addEventListener('click', function () {
            ConfirmDialog.show({
              title: 'Stop arranging?',
              message: 'The players\' times are dropped. The match keeps any date it has, and they can start again.',
              confirmLabel: 'Stop'
            }).then(function (yes) {
              if (!yes) return;
              WorkingIndicator.withWorking(ApiClient.post('cancelSchedule', { fixtureId: x.fixtureId }), 'Stopping…')
                .then(function () {
                  stop.closest('p').textContent = 'Arranging stopped.';
                  return load();
                })
                .catch(function (err) { AccountSession.showDialogError(err.message); });
            });
          });
        }
        var del = form.querySelector('.js-fixture-delete');
        if (del) del.addEventListener('click', function () { confirmDeleteFixture(x, 'Delete this fixture?', 'Fixture deleted'); });
      }).catch(function (err) {
        BriefMessage.show(err.message, document.body, { durationMs: 2400 });
      });
    }

    /* ---------- replace or swap a player (feedback-2026-12-16 item 5) ---------- */

    /**
     * The choices for side `side` of fixture f: { free: players to put in, swap: players to swap with }.
     * Draw: free = ticked players in no match; swap = players placed in other draw matches (first-round
     * match shown; a bye's next-round place moves with them). League: the same week and group only.
     */
    function swapChoices(f, side, players) {
      var comp = data.competition;
      var type = comp.competitionType;
      var bracket = League.isBracket(comp);
      var from = side === 'a' ? f.playerAId : f.playerBId;
      var all = League.visibleFixtures(data.fixtures || []);
      var scope = bracket
        ? all.filter(function (x) { return !/^CP-/i.test(x.roundLabel || ''); })
        : all.filter(function (x) { return x.roundLabel === f.roundLabel && x.groupId === f.groupId; });
      var where = {};   // playerId -> first match they are placed in directly
      var busy = {};    // playerId -> placed in a match that has a result (can't move)
      var seen = {};
      League.byRound(scope, type).forEach(function (r) {
        r.fixtures.forEach(function (x) {
          [['a', x.playerAId, x.slotA], ['b', x.playerBId, x.slotB]].forEach(function (s) {
            if (!s[1]) return;
            seen[s[1]] = true;
            if (s[2]) return;
            if (League.hasResult(x)) busy[s[1]] = true;
            if (!where[s[1]]) where[s[1]] = { f: x, side: s[0] };
          });
        });
      });
      var pool = bracket ? players : players.filter(function (p) { return p.groupId === f.groupId; });
      var free = pool.filter(function (p) { return !seen[p.playerId]; });
      var swap = pool.filter(function (p) {
        var w = where[p.playerId];
        return w && p.playerId !== from && !busy[p.playerId] && w.f.fixtureId !== f.fixtureId;
      }).map(function (p) {
        var w = where[p.playerId];
        var opp = w.side === 'a' ? (w.f.isBye ? 'Bye' : (w.f.playerBName || 'TBC')) : (w.f.playerAName || 'TBC');
        return { player: p, f: w.f, text: (bracket ? League.matchTitle(w.f, type) + ', ' : '') + 'v ' + opp };
      });
      return { free: free, swap: swap };
    }

    function openSwap(f, side) {
      var comp = data.competition;
      var bracket = League.isBracket(comp);
      loadRoster().then(function (players) {
        var name = side === 'a' ? f.playerAName : f.playerBName;
        var opp = side === 'a' ? (f.isBye ? 'Bye' : (f.playerBName || 'TBC')) : (f.playerAName || 'TBC');
        var c = swapChoices(f, side, players);
        var pick = function (p, label, meta, withId) {
          return '<li><button type="button" class="swap-pick" data-player="' + esc(p.playerId) + '"' + (withId ? ' data-with="' + esc(withId) + '"' : '') + '>' +
            '<span class="swap-pick__name">' + esc(label) + '</span>' + (meta ? '<span class="swap-pick__meta">' + esc(meta) + '</span>' : '') + '</button></li>';
        };
        var body = '<p class="account-dialog__hint">' + esc(League.matchTitle(f, comp.competitionType)) + ': <strong>' + esc(name) + '</strong> v ' + esc(opp) + '. ' +
          (bracket ? 'In a draw, a player\'s places move together, including the next-round place a bye gives them.'
            : 'Only this week\'s matches in this group.') + '</p>';
        body += '<h3 class="swap-head">' + (bracket ? 'Not in a match yet' : 'No match this week') + '</h3>' +
          (c.free.length
            ? '<ul class="swap-list" data-help="fixtures.swapFree">' + c.free.map(function (p) { return pick(p, p.playerName, 'takes ' + name + '\'s place'); }).join('') + '</ul>'
            : '<p class="muted small">' + (bracket ? 'Every player ticked for the draw is in a match. Tick more on the Players tab.' : 'Everyone in this group has a match this week.') + '</p>');
        body += '<h3 class="swap-head">Swap with</h3>' +
          (c.swap.length
            ? '<ul class="swap-list" data-help="fixtures.swapWith">' + c.swap.map(function (x) { return pick(x.player, x.player.playerName, x.text, bracket ? '' : x.f.fixtureId); }).join('') + '</ul>'
            : '<p class="muted small">No other player can be swapped in: matches with a result can\'t change.</p>');
        var form = AccountSession.openDialog({ title: 'Replace ' + name, className: 'account-dialog__card--wide', body: body });
        form.addEventListener('click', function (ev) {
          var b = ev.target.closest('.swap-pick');
          if (!b) return;
          var payload = { compId: comp.compId, fixtureId: f.fixtureId, side: side, playerId: b.getAttribute('data-player') };
          if (b.getAttribute('data-with')) payload.withFixtureId = b.getAttribute('data-with');
          Array.prototype.forEach.call(form.querySelectorAll('.swap-pick'), function (x) { x.disabled = true; });
          WorkingIndicator.withWorking(ApiClient.post('swapFixturePlayer', payload), 'Saving…')
            .then(function () {
              AccountSession.closeDialog();
              BriefMessage.show(b.closest('.swap-list').getAttribute('data-help') === 'fixtures.swapWith' ? 'Swapped' : 'Replaced', document.body, { durationMs: 1200 });
              return changed();
            })
            .catch(function (err) {
              Array.prototype.forEach.call(form.querySelectorAll('.swap-pick'), function (x) { x.disabled = false; });
              AccountSession.showDialogError(err.message);
            });
        });
      }).catch(function (err) {
        BriefMessage.show(err.message, document.body, { durationMs: 2400 });
      });
    }

    /* ---------- swap places in a round (feedback-2026-12-19 item 5) ---------- */

    function placeText(x, s) {
      var slot = s === 'a' ? x.slotA : x.slotB;
      var pid = s === 'a' ? x.playerAId : x.playerBId;
      var name = s === 'a' ? x.playerAName : x.playerBName;
      var label = (slot.indexOf('wo:') === 0 ? 'Winner of ' : 'Loser of ') + slot.slice(3);
      return pid ? name + ' (' + label + ')' : label;
    }

    /** A place fed from another match: swap it with another such place in the same round. */
    function openPlaceSwap(f, side) {
      var comp = data.competition;
      var type = comp.competitionType;
      var key = League.roundOf(f, type).key;
      var fed = function (slot) { return !!slot && /^(wo|lo):/.test(slot); };
      var choices = [];
      League.visibleFixtures(data.fixtures || []).forEach(function (x) {
        if (League.hasResult(x) || /^CP-/i.test(x.roundLabel || '') || League.roundOf(x, type).key !== key) return;
        ['a', 'b'].forEach(function (s) {
          if (x.fixtureId === f.fixtureId && s === side) return;
          if (fed(s === 'a' ? x.slotA : x.slotB)) choices.push({ f: x, side: s });
        });
      });
      var other = side === 'a' ? 'b' : 'a';
      var opp = (other === 'a' ? f.slotA : f.slotB) ? placeText(f, other) : ((other === 'a' ? f.playerAName : f.playerBName) || 'TBC');
      var body = '<p class="account-dialog__hint">' + esc(League.matchTitle(f, type)) + ': <strong>' + esc(placeText(f, side)) + '</strong> v ' + esc(opp) +
        '. A place filled from another match can swap with another such place in this round; whoever is already in it moves too.</p>' +
        '<h3 class="swap-head">Swap with a place in this round</h3>' +
        (choices.length
          ? '<ul class="swap-list" data-help="fixtures.swapPlaceWith">' + choices.map(function (c) {
            return '<li><button type="button" class="swap-pick" data-with="' + esc(c.f.fixtureId) + '" data-with-side="' + c.side + '">' +
              '<span class="swap-pick__name">' + esc(placeText(c.f, c.side)) + '</span>' +
              '<span class="swap-pick__meta">' + esc(League.matchTitle(c.f, type) + (c.f.roundLabel ? ' (' + c.f.roundLabel + ')' : '')) + '</span></button></li>';
          }).join('') + '</ul>'
          : '<p class="muted small">No other place in this round can be swapped: matches with a result can\'t change.</p>');
      var form = AccountSession.openDialog({ title: 'Swap ' + placeText(f, side), className: 'account-dialog__card--wide', body: body });
      form.addEventListener('click', function (ev) {
        var b = ev.target.closest('.swap-pick');
        if (!b) return;
        var payload = { compId: comp.compId, fixtureId: f.fixtureId, side: side, withFixtureId: b.getAttribute('data-with'), withSide: b.getAttribute('data-with-side') };
        Array.prototype.forEach.call(form.querySelectorAll('.swap-pick'), function (x) { x.disabled = true; });
        WorkingIndicator.withWorking(ApiClient.post('swapFixturePlace', payload), 'Saving…')
          .then(function () {
            AccountSession.closeDialog();
            BriefMessage.show('Swapped', document.body, { durationMs: 1200 });
            return changed();
          })
          .catch(function (err) {
            Array.prototype.forEach.call(form.querySelectorAll('.swap-pick'), function (x) { x.disabled = false; });
            AccountSession.showDialogError(err.message);
          });
      });
    }

    /* ---------- a draw's empty places (feedback-2026-12-16 item 6) ---------- */

    /**
     * Matches the draw waits on that don't exist (a later match says "Winner of W1-2" or "Loser of
     * W1-2" but there is no W1-2), in draw order: [{ code, feeds, loserFeeds: [labels], loserNeeded }].
     */
    function emptyPlaces() {
      var all = data.fixtures || [];
      var have = {};
      all.forEach(function (f) { have[f.roundLabel] = true; });
      var by = {};
      all.forEach(function (f) {
        [f.slotA, f.slotB].forEach(function (s) {
          var m = String(s || '').match(/^(wo|lo):(.+)$/);
          if (!m || have[m[2]]) return;
          var p = by[m[2]] || (by[m[2]] = { code: m[2], feeds: [], loserFeeds: [], loserNeeded: false });
          p.feeds.push(f.roundLabel);
          if (m[1] === 'lo') { p.loserNeeded = true; p.loserFeeds.push(f.roundLabel); }
        });
      });
      var type = data.competition.competitionType;
      return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) {
        var ra = League.roundOf({ roundLabel: a.code, stage: 'knockout' }, type);
        var rb = League.roundOf({ roundLabel: b.code, stage: 'knockout' }, type);
        return ra.order - rb.order || (a.code < b.code ? -1 : 1);
      });
    }

    /** Players ticked for the draw who are in no match. */
    function playersInNoMatch(players) {
      var seen = {};
      (data.fixtures || []).forEach(function (f) {
        if (f.playerAId) seen[f.playerAId] = true;
        if (f.playerBId) seen[f.playerBId] = true;
      });
      return players.filter(function (p) { return !seen[p.playerId]; });
    }

    /**
     * Who most likely goes in an empty place (feedback 2026-12-17), as side values: players ticked for
     * the draw but in no match (a first-round place); the winner of an earlier match whose winner goes
     * nowhere now (in a double elimination: on the same side), or the player of such a bye; in a
     * losers-side place, the loser of a winners-side match whose loser goes nowhere.
     */
    function likelySides(code, players, free) {
      var type = data.competition.competitionType;
      var all = data.fixtures || [];
      var at = League.roundOf({ roundLabel: code, stage: 'knockout' }, type);
      var refs = {};
      all.forEach(function (f) { if (f.slotA) refs[f.slotA] = true; if (f.slotB) refs[f.slotB] = true; });
      var names = {};
      players.forEach(function (p) { names[p.playerId] = p.playerName; });
      var out = [];
      var firstRound = !all.some(function (f) {
        var r = League.roundOf(f, type);
        return f.roundLabel !== code && r.side !== 'playoff' && r.order < at.order && (at.side !== 'winners' || r.side === 'winners');
      });
      if (firstRound) free.forEach(function (p) { out.push({ value: 'p:' + p.playerId, label: p.playerName }); });
      all.forEach(function (f) {
        var r = League.roundOf(f, type);
        if (r.side === 'playoff' || f.roundLabel === 'GF-R' || r.order >= at.order) return;
        if (at.side === 'winners' && r.side !== 'winners') return;
        // A losers-side place takes losers-side winners and winners-side losers.
        var winnerFits = at.side !== 'losers' || r.side === 'losers';
        var bye = f.isBye || f.slotA === 'bye' || f.slotB === 'bye';
        if (bye) {
          if (!winnerFits) return;
          var pid = f.slotB === 'bye' ? f.playerAId : f.playerBId;
          if (!pid) return;
          // The bye's player has no place after it any more: their next match is the empty one.
          var placed = all.some(function (o) {
            return o !== f && !/^CP-/i.test(o.roundLabel || '') && ((o.playerAId === pid && !o.slotA) || (o.playerBId === pid && !o.slotB));
          });
          if (!placed) out.push({ value: 'p:' + pid, label: (names[pid] || f.playerAName || f.playerBName || 'Player') + ' (bye in ' + f.roundLabel + ')' });
          return;
        }
        if (winnerFits && !refs['wo:' + f.roundLabel]) out.push({ value: 's:wo:' + f.roundLabel, label: 'Winner of ' + League.matchTitle(f, type) });
        if (at.side === 'losers' && r.side === 'winners' && !refs['lo:' + f.roundLabel]) {
          out.push({ value: 's:lo:' + f.roundLabel, label: 'Loser of ' + League.matchTitle(f, type) });
        }
      });
      return out;
    }

    function openDrawMatch() {
      var comp = data.competition;
      var type = comp.competitionType;
      loadRoster().then(function (players) {
        var places = emptyPlaces();
        if (!places.length) { BriefMessage.show('The draw has no empty places.', addDrawBtn, { durationMs: 2000 }); return; }
        var free = playersInNoMatch(players);
        var freeIds = {};
        free.forEach(function (p) { freeIds[p.playerId] = true; });
        var placeText = function (p) {
          return League.matchTitle({ roundLabel: p.code, stage: 'knockout', compId: comp.compId }, type) + ' (' + p.code + ')';
        };
        // The likely sides for the chosen place come first (and are filled in when there are just two).
        var sideOptionsHtml = function (likely, withBye, selected) {
          var opt = function (v, label) { return '<option value="' + esc(v) + '"' + (v === selected ? ' selected' : '') + '>' + esc(label) + '</option>'; };
          var opts = sideOptions(players.filter(function (p) { return !freeIds[p.playerId]; }), selected)
            .replace('<option value="">Choose…</option>', '');
          return '<option value="">Choose…</option>' +
            (likely.length ? '<optgroup label="Likely for this place">' + likely.map(function (x) { return opt(x.value, x.label); }).join('') + '</optgroup>' : '') +
            (free.length ? '<optgroup label="Not in a match yet">' + free.map(function (p) { return opt('p:' + p.playerId, p.playerName); }).join('') + '</optgroup>' : '') +
            (withBye ? opt('bye', 'Bye') : '') + opts;
        };
        var sideSelect = function (name) {
          return '<select class="field__input" name="' + name + '" data-help="fixtures.dSide"></select>';
        };
        var body =
          '<p class="account-dialog__hint">A place in the draw that later matches wait on but which has no match, for example after one was deleted. The sides most likely to go in it are listed first.</p>' +
          '<label class="field"><span class="field__label">Place in the draw</span><select class="field__input" name="code" data-help="fixtures.dPlace">' +
          places.map(function (p) { return '<option value="' + esc(p.code) + '">' + esc(placeText(p)) + '</option>'; }).join('') + '</select>' +
          '<span class="field__hint js-place-hint"></span></label>' +
          '<div class="field-row">' +
          '<label class="field"><span class="field__label">Player</span>' + sideSelect('sideA') + '</label>' +
          '<label class="field"><span class="field__label">Opponent</span>' + sideSelect('sideB') + '</label>' +
          '<label class="field"><span class="field__label">Best of</span><select class="field__input" name="bestOf" data-help="fixtures.fBestOf">' + bestOfOptions(comp.bestOf) + '</select></label>' +
          '</div>';
        var form = AccountSession.openDialog({
          title: 'Add match to the draw',
          className: 'account-dialog__card--wide',
          body: body,
          submitLabel: 'Add',
          onSubmit: function (fm) {
            var el = fm.elements;
            var place = places.filter(function (p) { return p.code === el.code.value; })[0];
            var a = el.sideA.value;
            var b = el.sideB.value;
            if (!place) throw new Error('Choose a place in the draw.');
            if (!a || !b) throw new Error('Choose both sides.');
            if (a === b) throw new Error('Choose two different sides.');
            if (b === 'bye' && place.loserNeeded) throw new Error(place.loserFeeds.join(', ') + (place.loserFeeds.length === 1 ? ' waits' : ' wait') + ' for the loser of ' + place.code + ', so it can\'t be a bye.');
            var side = function (v) {
              return v === 'bye' ? { id: '', slot: 'bye' } : v.indexOf('p:') === 0 ? { id: v.slice(2), slot: '' } : { id: '', slot: v.slice(2) };
            };
            var sa = side(a), sb = side(b);
            return ApiClient.post('upsertFixture', {
              compId: comp.compId, fixtureId: '', roundLabel: place.code, roundName: '',
              playerAId: sa.id, slotA: sa.slot, playerBId: sb.id, slotB: sb.slot, bestOf: Number(el.bestOf.value), matchDate: '', matchTime: ''
            }).then(function () {
              AccountSession.closeDialog();
              BriefMessage.show('Match added', document.body, { durationMs: 1200 });
              return changed();
            });
          }
        });
        var hint = function () {
          var p = places.filter(function (x) { return x.code === form.elements.code.value; })[0];
          form.querySelector('.js-place-hint').textContent = p
            ? 'Waited on by ' + p.feeds.join(', ') + '.' + (p.loserNeeded ? ' ' + p.loserFeeds.join(', ') + ' needs its loser, so it can\'t be a bye.' : ' With a bye, the player goes straight through.')
            : '';
        };
        var placeBestOf = function () {
          form.elements.bestOf.value = String(roundDefault(keyOf({ roundLabel: form.elements.code.value, stage: 'knockout', compId: comp.compId })));
        };
        var fillSides = function () {
          var likely = likelySides(form.elements.code.value, players, free);
          var two = likely.length === 2;
          form.elements.sideA.innerHTML = sideOptionsHtml(likely, false, two ? likely[0].value : '');
          form.elements.sideB.innerHTML = sideOptionsHtml(likely, true, two ? likely[1].value : '');
        };
        hint();
        placeBestOf();
        fillSides();
        form.elements.code.addEventListener('change', function () { hint(); placeBestOf(); fillSides(); });
      }).catch(function (err) {
        BriefMessage.show(err.message, document.body, { durationMs: 2400 });
      });
    }

    /* ---------- playoff matches (brackets) ---------- */

    /** Choices for a playoff side: the draw's players, then the winner or loser of each match. */
    function sideOptions(players, selected) {
      var matches = League.visibleFixtures(data.fixtures || []).filter(function (f) {
        return !f.isBye && !/^CP-/i.test(f.roundLabel || '') && f.roundLabel !== 'GF-R';
      });
      var type = data.competition.competitionType;
      var opt = function (value, label) {
        return '<option value="' + esc(value) + '"' + (value === selected ? ' selected' : '') + '>' + esc(label) + '</option>';
      };
      var byRound = League.byRound(matches, type);
      return '<option value="">Choose…</option>' +
        '<optgroup label="Loser of">' + byRound.map(function (r) {
          return r.fixtures.map(function (f) { return opt('s:lo:' + f.roundLabel, 'Loser of ' + League.matchTitle(f, type)); }).join('');
        }).join('') + '</optgroup>' +
        '<optgroup label="Winner of">' + byRound.map(function (r) {
          return r.fixtures.map(function (f) { return opt('s:wo:' + f.roundLabel, 'Winner of ' + League.matchTitle(f, type)); }).join('');
        }).join('') + '</optgroup>' +
        '<optgroup label="Player">' + players.map(function (p) { return opt('p:' + p.playerId, p.playerName); }).join('') + '</optgroup>';
    }

    function sideValue(slot, playerId) {
      if (slot && /^(wo|lo):/.test(slot)) return 's:' + slot;
      return playerId ? 'p:' + playerId : '';
    }

    function nextPlayoffLabel() {
      var n = 0;
      (data.fixtures || []).forEach(function (f) {
        var m = String(f.roundLabel || '').match(/^CP-(\d+)$/i);
        if (m) n = Math.max(n, Number(m[1]));
      });
      return 'CP-' + (n + 1);
    }

    function openPlayoff(f) {
      var comp = data.competition;
      loadRoster().then(function (players) {
        var isNew = !f;
        var has = function (code) { return (data.fixtures || []).some(function (x) { return x.roundLabel === code; }); };
        var anyCp = (data.fixtures || []).some(function (x) { return /^CP-/i.test(x.roundLabel || ''); });
        // A first playoff in a knockout with semi-finals starts as the third-place match.
        var third = isNew && !anyCp && comp.competitionType === 'knockout' && has('SF1') && has('SF2');
        var x = f || { roundLabel: nextPlayoffLabel(), roundName: third ? 'Third place' : '', matchDate: '', bestOf: comp.bestOf,
          slotA: third ? 'lo:SF1' : '', slotB: third ? 'lo:SF2' : '', playerAId: '', playerBId: '' };
        var locked = !isNew && League.hasResult(f);
        var body =
          '<p class="account-dialog__hint">A match outside the main draw, such as a third-place match. Each side is a player, or the winner or loser of a match in the draw, filled in when that match is played.</p>' +
          (locked ? '<p class="account-dialog__hint">This match has a result, so its players and best of can\'t change. Clear the result first.</p>' : '') +
          '<label class="field"><span class="field__label">Name</span><input class="field__input" name="roundName" maxlength="60" value="' + esc(x.roundName || '') + '" placeholder="e.g. Third place" required data-help="fixtures.pName"></label>' +
          '<div class="field-row">' +
          '<label class="field"><span class="field__label">Side 1</span><select class="field__input" name="sideA" data-help="fixtures.pSide"' + (locked ? ' disabled' : '') + '>' + sideOptions(players, sideValue(x.slotA, x.playerAId)) + '</select></label>' +
          '<label class="field"><span class="field__label">Side 2</span><select class="field__input" name="sideB" data-help="fixtures.pSide"' + (locked ? ' disabled' : '') + '>' + sideOptions(players, sideValue(x.slotB, x.playerBId)) + '</select></label>' +
          '<label class="field"><span class="field__label">Date</span><input class="field__input" type="date" name="matchDate" value="' + esc(x.matchDate || '') + '" data-help="fixtures.fDate"></label>' +
          '<label class="field"><span class="field__label">Time</span><select class="field__input" name="matchTime" data-help="fixtures.fTime">' + Formatters.hourOptions(x.matchTime || '') + '</select></label>' +
          '<label class="field"><span class="field__label">Best of</span><select class="field__input" name="bestOf" data-help="fixtures.fBestOf"' + (locked ? ' disabled title="It has a result, so its length can\'t change"' : '') + '>' + bestOfOptions(x.bestOf || comp.bestOf) + '</select></label>' +
          '</div>';
        var form = AccountSession.openDialog({
          title: isNew ? 'Add playoff match' : 'Edit playoff match',
          className: 'account-dialog__card--wide',
          body: body,
          submitLabel: isNew ? 'Add' : 'Save',
          footer: isNew ? '' : deleteFooter(x, 'Delete this match'),
          onSubmit: function (fm) {
            var el = fm.elements;
            var name = el.roundName.value.trim();
            if (!name) throw new Error('Give the match a name, such as Third place.');
            var payload = { compId: comp.compId, fixtureId: isNew ? '' : x.fixtureId, roundLabel: x.roundLabel, roundName: name,
              matchDate: el.matchDate.value, matchTime: el.matchDate.value ? el.matchTime.value : '', bestOf: locked ? x.bestOf : Number(el.bestOf.value) };
            if (locked) {
              payload.playerAId = x.playerAId || ''; payload.slotA = x.slotA || '';
              payload.playerBId = x.playerBId || ''; payload.slotB = x.slotB || '';
            } else {
              var a = el.sideA.value;
              var b = el.sideB.value;
              if (!a || !b) throw new Error('Choose both sides.');
              if (a === b) throw new Error('Choose two different sides.');
              payload.playerAId = a.indexOf('p:') === 0 ? a.slice(2) : '';
              payload.slotA = a.indexOf('s:') === 0 ? a.slice(2) : '';
              payload.playerBId = b.indexOf('p:') === 0 ? b.slice(2) : '';
              payload.slotB = b.indexOf('s:') === 0 ? b.slice(2) : '';
            }
            return ApiClient.post('upsertFixture', payload).then(function () {
              AccountSession.closeDialog();
              BriefMessage.show(isNew ? 'Playoff added' : 'Saved', document.body, { durationMs: 1200 });
              return changed();
            });
          }
        });
        var del = form.querySelector('.js-fixture-delete');
        if (del) del.addEventListener('click', function () { confirmDeleteFixture(x, 'Delete this playoff?', 'Playoff deleted'); });
      }).catch(function (err) {
        BriefMessage.show(err.message, document.body, { durationMs: 2400 });
      });
    }

    /* ---------- wiring ---------- */

    list.addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-act="edit-fixture"], button[data-act="swap-player"], button[data-act="swap-place"]');
      if (!btn) return;
      var li = btn.closest('[data-fixture]');
      var f = li && find(li.getAttribute('data-fixture'));
      if (!f) return;
      if (btn.getAttribute('data-act') === 'swap-player') openSwap(f, btn.getAttribute('data-side'));
      else if (btn.getAttribute('data-act') === 'swap-place') openPlaceSwap(f, btn.getAttribute('data-side'));
      else if (/^CP-/i.test(f.roundLabel || '')) openPlayoff(f);
      else openFixtureDialog(f);
    });
    addDrawBtn.addEventListener('click', openDrawMatch);
    list.addEventListener('change', function (ev) {
      if (ev.target.classList.contains('js-round-bestof')) setRoundBestOf(ev.target);
    });
    addBtn.addEventListener('click', function () {
      if (data && League.isBracket(data.competition)) openPlayoff(null);
      else openFixtureDialog(null);
    });
    root.querySelector('.js-draw-dismiss').addEventListener('click', function () {
      dismissedCheck = checkBox.querySelector('.draw-check__text').textContent;
      checkBox.hidden = true;
    });

    load();
    return { reload: load };
  }

  return { mount: mount, drawProblems: drawProblems };
})();
