/**
 * top-breaks.html: the highest breaks, across the whole club or in one snooker competition.
 * For a league with more than one group, a Group picker narrows the list to one group; for a
 * league with a linked knockout stage, "Include the knockout" (on by default) adds its breaks.
 */
var TopBreaksPage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var club = null;
  var compsById = {};
  var allComps = [];
  var groupsFor = '';  // the competition whose groups the Group picker holds

  function render(list) {
    var box = document.getElementById('breaks-body');
    if (!list.length) {
      box.innerHTML = '<p class="muted">No breaks recorded yet. Breaks are added with a snooker match\'s result.</p>';
      return;
    }
    var me = League.myPlayerId(club);
    // The Competition column: for the whole club, or when a league's knockout breaks are mixed in.
    var all = !document.getElementById('comp-select').value ||
      list.some(function (b) { return b.compId !== list[0].compId; });
    box.innerHTML = '<section class="card standings"><div class="table-scroll"><table class="st st--breaks">' +
      '<thead><tr><th class="st__pos" scope="col">#</th><th class="st__name" scope="col">Player</th><th scope="col" class="st__pts">Break</th>' +
      '<th class="st__name st__wide" scope="col">Against</th>' + (all ? '<th class="st__name st__wide" scope="col">Competition</th>' : '') +
      '<th scope="col">Date</th></tr></thead><tbody>' +
      list.map(function (b, i) {
        return '<tr' + (b.playerId === me ? ' class="is-me"' : '') + '><td class="st__pos">' + (i + 1) + '</td>' +
          '<th class="st__name" scope="row">' + League.playerLink(b.playerId, b.playerName) + '</th>' +
          '<td class="st__pts">' + esc(b.value) + '</td>' +
          '<td class="st__name st__wide">' + esc(b.opponentName) + '</td>' +
          (all ? '<td class="st__name st__wide">' + esc(b.compName) + '</td>' : '') +
          '<td>' + esc(b.matchDate ? Formatters.formatDate(b.matchDate) : '') + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';
  }

  /** Refills the Group picker when the competition changes; resolves once it is ready. */
  function syncGroups(compId) {
    var wrap = document.getElementById('group-filter-wrap');
    var gsel = document.getElementById('group-filter');
    if (compId === groupsFor) return Promise.resolve();
    groupsFor = compId;
    gsel.innerHTML = '';
    wrap.hidden = true;
    var comp = compsById[compId];
    if (!comp || comp.competitionType !== 'league') return Promise.resolve();
    return ApiClient.get('getCompetitionGroups', { compId: compId }).then(function (res) {
      if (groupsFor !== compId) return;
      var groups = res.groups || [];
      gsel.innerHTML = '<option value="">All groups</option>' + groups.map(function (g) {
        return '<option value="' + esc(g.groupId) + '">' + esc(g.name) + '</option>';
      }).join('');
      wrap.hidden = groups.length < 2;
    }).catch(function () { /* no picker; the list still loads */ });
  }

  /** "Include the knockout": shown for a league with a stage; greyed while one group is picked. */
  function syncStages(compId) {
    var comp = compsById[compId];
    var has = !!comp && comp.competitionType === 'league' && League.stagesOf(allComps, compId).length > 0;
    var group = document.getElementById('group-filter').value;
    var box = document.getElementById('stages-filter');
    document.getElementById('stages-wrap').hidden = !has;
    box.disabled = !!group;
    return has && !group && box.checked;
  }

  /**
   * "Breaks of 50 or more." from the minimum of each competition in the list: the one chosen
   * (with its knockout stages when they are included), or every snooker competition for the club.
   */
  function syncMin(compId, withStages) {
    var min = document.getElementById('breaks-min');
    var comps = compId
      ? [compsById[compId]].concat(withStages ? League.stagesOf(allComps, compId) : [])
      : allComps.filter(function (c) { return c.gameType === 'snooker' && !c.archived; });
    comps = comps.filter(Boolean);
    var values = comps.map(function (c) { return c.minTopBreak || 0; });
    var set = values.filter(function (v, i) { return values.indexOf(v) === i; });
    var text = '';
    if (set.length === 1 && set[0] > 0) {
      text = 'Breaks of ' + set[0] + ' or more.';
    } else if (set.length > 1) {
      var parts = comps.filter(function (c) { return c.minTopBreak > 0; })
        .map(function (c) { return c.name + ' ' + c.minTopBreak; });
      text = 'Smallest break listed: ' + parts.join(', ') + '.';
    }
    min.textContent = text;
    min.hidden = !text;
  }

  function load() {
    var compId = document.getElementById('comp-select').value;
    var limit = document.getElementById('breaks-limit').value;
    League.setCompInQuery(compId);
    return syncGroups(compId).then(function () {
      var params = { limit: limit };
      if (compId) params.comp = compId;
      var group = document.getElementById('group-filter').value;
      if (compId && group) params.group = group;
      var stages = syncStages(compId);
      if (stages) params.withStages = 1;
      syncMin(compId, stages);
      return ApiClient.get('getTopBreaks', params);
    })
      .then(function (res) { render(res.breaks || []); })
      .catch(function (err) { document.getElementById('breaks-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>'; });
  }

  function init() {
    requireClub({ mainElId: 'page-content' }).then(function (r) {
      if (!r.ok) return;
      club = r.club;
      var select = document.getElementById('comp-select');
      ApiClient.get('getCompetitions', { archived: 1 }).then(function (res) {
        allComps = res.competitions || [];
        var snooker = allComps.filter(function (c) { return c.gameType === 'snooker'; });
        snooker.forEach(function (c) { compsById[c.compId] = c; });
        var wanted = League.compFromQuery() || League.rememberedComp();
        select.innerHTML = '<option value="">Whole club</option>' + snooker.map(function (c) {
          return '<option value="' + esc(c.compId) + '"' + (c.compId === wanted ? ' selected' : '') + '>' + esc(c.name) + (c.archived ? ' (archived)' : '') + '</option>';
        }).join('');
        select.addEventListener('change', load);
        document.getElementById('breaks-limit').addEventListener('change', load);
        document.getElementById('group-filter').addEventListener('change', load);
        document.getElementById('stages-filter').addEventListener('change', load);
        return load();
      }).catch(function (err) {
        document.getElementById('breaks-body').innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
    });
  }

  return { init: init };
})();
