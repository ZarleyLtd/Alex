/**
 * fixtures.html: a competition's matches. Knockouts and double eliminations open on the drawn
 * bracket (Bracket), with a List view; leagues list matches by week with filters (group, played
 * or not, my matches). Players, approvers and club admins enter results from here
 * (ResultDialog); club admins also add, edit and delete fixtures, and add playoff matches
 * (CP-n) to a bracket.
 */
var FixturesPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var data = null;      // getFixtures response
  var roster = null;    // the competition's players, for the admin fixture dialog
  var view = 'draw';    // brackets: 'draw' or 'list'

  function isAdmin() {
    return AccountSession.isClubAdmin(club.clubId);
  }

  function find(fixtureId) {
    return (data.fixtures || []).filter(function (f) { return f.fixtureId === fixtureId; })[0] || null;
  }

  /* ---------- render ---------- */

  function filtered() {
    var group = document.getElementById('group-filter').value;
    var show = document.getElementById('show-filter').value;
    var mine = document.getElementById('mine-filter').checked ? League.myPlayerId(club) : '';
    return League.visibleFixtures(data.fixtures || []).filter(function (f) {
      if (group && f.groupId !== group) return false;
      if (show === 'open' && (League.hasResult(f) || f.isBye)) return false;
      if (show === 'played' && !League.hasResult(f)) return false;
      if (mine && f.playerAId !== mine && f.playerBId !== mine) return false;
      return true;
    });
  }

  function render() {
    var box = document.getElementById('fixtures-body');
    var comp = data.competition;
    if (!comp) {
      box.innerHTML = '<p class="muted">No competitions yet.</p>';
      return;
    }
    var all = data.fixtures || [];
    if (!all.length) {
      box.innerHTML = '<p class="muted">No fixtures yet.' +
        (isAdmin() ? ' Make them on the <a href="' + esc(AppConfig.pageUrl('competitions.html', { comp: comp.compId })) + '">Competitions</a> page.' : '') + '</p>';
      return;
    }
    var admin = isAdmin();
    if (League.isBracket(comp) && view === 'draw') {
      box.innerHTML = Bracket.html({ competition: comp, fixtures: all, club: club, admin: admin, handicaps: data.handicaps });
      return;
    }
    var list = filtered();
    if (!list.length) {
      box.innerHTML = '<p class="muted">No matches fit these filters.</p>';
      return;
    }
    var groupNames = {};
    (data.groups || []).forEach(function (g) { groupNames[g.groupId] = g.name; });
    var manyGroups = !League.isBracket(comp) && (data.groups || []).length > 1 && !document.getElementById('group-filter').value;
    box.innerHTML = League.byRound(list, comp.competitionType).map(function (r) {
      var played = r.fixtures.filter(League.hasResult).length;
      var real = r.fixtures.filter(function (f) { return !f.isBye; }).length;
      return '<section class="round">' +
        '<h2 class="round__title">' + esc(r.title) + ' <span class="round__count">' + played + ' of ' + real + ' played</span></h2>' +
        '<ul class="fx-list">' + r.fixtures.map(function (f) {
          return League.fixtureRow(f, { club: club, admin: admin && !f.isBye, compType: comp.competitionType, handicaps: data.handicaps, groupName: manyGroups ? groupNames[f.groupId] : '' });
        }).join('') + '</ul></section>';
    }).join('');
  }

  function renderSummary() {
    var comp = data.competition;
    var el = document.getElementById('comp-summary');
    if (!comp) { el.textContent = ''; return; }
    var all = League.visibleFixtures(data.fixtures || []).filter(function (f) { return !f.isBye; });
    var played = all.filter(League.hasResult).length;
    el.innerHTML = esc([Formatters.compTypeLabel(comp.competitionType), Formatters.gameLabel(comp.gameType),
      League.bestOfText(comp.bestOf, comp.gameType)].join(' · ')) +
      (all.length ? ' · ' + played + ' of ' + all.length + ' played' : '') +
      (comp.competitionType === 'league'
        ? ' · <a href="' + esc(AppConfig.pageUrl('standings.html', { comp: comp.compId })) + '">Standings</a>'
        : '');
  }

  function renderFilters() {
    var comp = data.competition;
    var groups = comp && !League.isBracket(comp) ? (data.groups || []) : [];
    var gsel = document.getElementById('group-filter');
    var keep = gsel.value;
    gsel.innerHTML = '<option value="">All groups</option>' + groups.map(function (g) {
      return '<option value="' + esc(g.groupId) + '"' + (g.groupId === keep ? ' selected' : '') + '>' + esc(g.name) + '</option>';
    }).join('');
    document.getElementById('group-filter-wrap').hidden = groups.length < 2;
    var bracket = League.isBracket(comp);
    var drawView = bracket && view === 'draw';
    var toggle = document.getElementById('view-toggle');
    toggle.hidden = !bracket;
    Array.prototype.forEach.call(toggle.querySelectorAll('button'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === view));
    });
    document.getElementById('show-filter-wrap').hidden = drawView;
    var me = League.myPlayerId(club);
    var mineWrap = document.getElementById('mine-wrap');
    var inIt = me && (data.fixtures || []).some(function (f) { return f.playerAId === me || f.playerBId === me; });
    mineWrap.hidden = !inIt || drawView;
    if (!inIt) document.getElementById('mine-filter').checked = false;
    var add = document.getElementById('fixture-add');
    add.hidden = !(comp && isAdmin() && (data.fixtures || []).length);
    add.textContent = bracket ? 'Add playoff match' : 'Add fixture';
    add.setAttribute('data-help', bracket ? 'fixtures.addPlayoff' : 'fixtures.add');
  }

  function load(compId) {
    League.setCompInQuery(compId);
    roster = null;
    return ApiClient.get('getFixtures', compId ? { comp: compId } : null)
      .then(function (res) {
        data = res;
        renderFilters();
        renderSummary();
        render();
      })
      .catch(function (err) {
        document.getElementById('fixtures-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
  }

  function reload() {
    return load(data && data.competition ? data.competition.compId : '');
  }

  /* ---------- admin: add, edit, delete fixtures ---------- */

  function loadRoster() {
    if (roster) return Promise.resolve(roster);
    return ApiClient.get('getPlayers', { comp: data.competition.compId }).then(function (res) {
      roster = res.players || [];
      return roster;
    });
  }

  function playerOptions(list, selected, withBye) {
    return '<option value="">Choose…</option>' +
      (withBye ? '<option value="bye"' + (selected === 'bye' ? ' selected' : '') + '>Bye</option>' : '') +
      list.map(function (p) {
        return '<option value="' + esc(p.playerId) + '"' + (p.playerId === selected ? ' selected' : '') + '>' + esc(p.playerName) + '</option>';
      }).join('');
  }

  function bestOfOptions(selected) {
    var out = '';
    for (var n = 1; n <= 25; n += 2) out += '<option value="' + n + '"' + (n === selected ? ' selected' : '') + '>' + n + '</option>';
    return out;
  }

  function openFixtureDialog(f) {
    var comp = data.competition;
    var bracket = League.isBracket(comp);
    loadRoster().then(function (players) {
      var isNew = !f;
      var groups = data.groups || [];
      var x = f || { groupId: groups[0] ? groups[0].groupId : '', roundLabel: '', roundName: '', playerAId: '', playerBId: '', matchDate: '', bestOf: comp.bestOf };
      var locked = !isNew && League.hasResult(f);
      var groupPlayers = function (gid) { return players.filter(function (p) { return !gid || p.groupId === gid; }); };
      var body = '';
      if (bracket) {
        body += '<p class="account-dialog__hint">' + esc(League.matchTitle(x, comp.competitionType)) + ': ' + esc(x.playerAName || 'TBC') + ' v ' + esc(x.isBye ? 'Bye' : (x.playerBName || 'TBC')) +
          '. The draw sets who plays; here you can set the date and the length of the match.</p>';
      } else {
        if (locked) body += '<p class="account-dialog__hint">This match has a result, so its players and week can\'t change. Clear the result first to change them.</p>';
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
        '<label class="field"><span class="field__label">Best of</span><select class="field__input" name="bestOf" data-help="fixtures.fBestOf">' + bestOfOptions(x.bestOf || comp.bestOf) + '</select></label>' +
        '</div>';

      var footer = isNew ? '' : '<button type="button" class="btn btn--small btn--quiet js-fixture-delete" data-help="fixtures.delete">Delete this fixture</button>';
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
            bestOf: Number(el.bestOf.value),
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
            var b = el.playerBId.value;
            payload.playerBId = b === 'bye' ? '' : b;
            payload.slotB = b === 'bye' ? 'bye' : '';
            if (!payload.roundLabel) throw new Error('Enter the week.');
            if (!payload.playerAId || !b) throw new Error('Choose both players.');
          }
          return ApiClient.post('upsertFixture', payload).then(function () {
            AccountSession.closeDialog();
            BriefMessage.show(isNew ? 'Fixture added' : 'Saved', document.body, { durationMs: 1200 });
            return reload();
          });
        }
      });

      if (!bracket) {
        var fillPlayers = function () {
          var gid = form.elements.groupId ? form.elements.groupId.value : x.groupId;
          var list = groupPlayers(gid);
          form.elements.playerAId.innerHTML = playerOptions(list, x.playerAId, false);
          form.elements.playerBId.innerHTML = playerOptions(list, x.isBye ? 'bye' : x.playerBId, true);
        };
        fillPlayers();
        if (form.elements.groupId) form.elements.groupId.addEventListener('change', fillPlayers);
      }
      var del = form.querySelector('.js-fixture-delete');
      if (del) {
        del.addEventListener('click', function () {
          ConfirmDialog.show({
            title: 'Delete this fixture?',
            message: (League.hasResult(x) ? 'Its result goes too. ' : '') + 'This can\'t be undone.',
            confirmLabel: 'Delete',
            danger: true
          }).then(function (yes) {
            if (!yes) return;
            WorkingIndicator.withWorking(ApiClient.post('deleteFixture', { fixtureId: x.fixtureId }), 'Deleting…')
              .then(function () {
                AccountSession.closeDialog();
                BriefMessage.show('Fixture deleted', document.body, { durationMs: 1200 });
                return reload();
              })
              .catch(function (err) { AccountSession.showDialogError(err.message); });
          });
        });
      }
    }).catch(function (err) {
      BriefMessage.show(err.message, document.body, { durationMs: 2400 });
    });
  }

  /* ---------- admin: playoff matches (brackets) ---------- */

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
        (locked ? '<p class="account-dialog__hint">This match has a result, so its players can\'t change. Clear the result first.</p>' : '') +
        '<label class="field"><span class="field__label">Name</span><input class="field__input" name="roundName" maxlength="60" value="' + esc(x.roundName || '') + '" placeholder="e.g. Third place" required data-help="fixtures.pName"></label>' +
        '<div class="field-row">' +
        '<label class="field"><span class="field__label">Side 1</span><select class="field__input" name="sideA" data-help="fixtures.pSide"' + (locked ? ' disabled' : '') + '>' + sideOptions(players, sideValue(x.slotA, x.playerAId)) + '</select></label>' +
        '<label class="field"><span class="field__label">Side 2</span><select class="field__input" name="sideB" data-help="fixtures.pSide"' + (locked ? ' disabled' : '') + '>' + sideOptions(players, sideValue(x.slotB, x.playerBId)) + '</select></label>' +
        '<label class="field"><span class="field__label">Date</span><input class="field__input" type="date" name="matchDate" value="' + esc(x.matchDate || '') + '" data-help="fixtures.fDate"></label>' +
        '<label class="field"><span class="field__label">Best of</span><select class="field__input" name="bestOf" data-help="fixtures.fBestOf">' + bestOfOptions(x.bestOf || comp.bestOf) + '</select></label>' +
        '</div>';
      var form = AccountSession.openDialog({
        title: isNew ? 'Add playoff match' : 'Edit playoff match',
        className: 'account-dialog__card--wide',
        body: body,
        submitLabel: isNew ? 'Add' : 'Save',
        footer: isNew ? '' : '<button type="button" class="btn btn--small btn--quiet js-fixture-delete" data-help="fixtures.delete">Delete this match</button>',
        onSubmit: function (fm) {
          var el = fm.elements;
          var name = el.roundName.value.trim();
          if (!name) throw new Error('Give the match a name, such as Third place.');
          var payload = { compId: comp.compId, fixtureId: isNew ? '' : x.fixtureId, roundLabel: x.roundLabel, roundName: name,
            matchDate: el.matchDate.value, bestOf: Number(el.bestOf.value) };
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
            return reload();
          });
        }
      });
      var del = form.querySelector('.js-fixture-delete');
      if (del) {
        del.addEventListener('click', function () {
          ConfirmDialog.show({ title: 'Delete this playoff?', message: (League.hasResult(x) ? 'Its result goes too. ' : '') + 'This can\'t be undone.', confirmLabel: 'Delete', danger: true })
            .then(function (yes) {
              if (!yes) return;
              WorkingIndicator.withWorking(ApiClient.post('deleteFixture', { fixtureId: x.fixtureId }), 'Deleting…')
                .then(function () { AccountSession.closeDialog(); BriefMessage.show('Playoff deleted', document.body, { durationMs: 1200 }); return reload(); })
                .catch(function (err) { AccountSession.showDialogError(err.message); });
            });
        });
      }
    }).catch(function (err) {
      BriefMessage.show(err.message, document.body, { durationMs: 2400 });
    });
  }

  /* ---------- wiring ---------- */

  function onListClick(ev) {
    var btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    var li = btn.closest('[data-fixture]');
    var f = li && find(li.getAttribute('data-fixture'));
    if (!f) return;
    if (btn.getAttribute('data-act') === 'result') {
      ResultDialog.open({ fixture: f, competition: data.competition, club: club, onSaved: reload });
    } else if (btn.getAttribute('data-act') === 'edit-fixture') {
      if (/^CP-/i.test(f.roundLabel || '')) openPlayoff(f);
      else openFixtureDialog(f);
    }
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      var select = document.getElementById('comp-select');
      document.getElementById('fixtures-body').addEventListener('click', onListClick);
      ['group-filter', 'show-filter', 'mine-filter'].forEach(function (id) {
        document.getElementById(id).addEventListener('change', render);
      });
      document.getElementById('fixture-add').addEventListener('click', function () {
        if (data && League.isBracket(data.competition)) openPlayoff(null);
        else openFixtureDialog(null);
      });
      document.getElementById('view-toggle').addEventListener('click', function (ev) {
        var b = ev.target.closest('button[data-view]');
        if (!b || b.getAttribute('data-view') === view) return;
        view = b.getAttribute('data-view');
        renderFilters();
        render();
      });
      window.addEventListener(AccountSession.EVENT_NAME, function () { if (data) { renderFilters(); render(); } });

      ApiClient.get('getCompetitions').then(function (res) {
        var chosen = League.fillCompSelect(select, res.competitions || []);
        select.hidden = !chosen;
        select.addEventListener('change', function () { load(select.value); });
        if (!chosen) {
          document.getElementById('fixtures-body').innerHTML = '<p class="muted">No competitions yet.</p>';
          document.getElementById('fixture-filters').hidden = true;
          return;
        }
        return load(chosen);
      }).catch(function (err) {
        document.getElementById('fixtures-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
    });
  }

  return { init: init };
})();
