/**
 * index.html: the landing page when there is no ?club=, the club's Home when there is.
 */
var HomePage = (function () {
  'use strict';

  var esc = Formatters.escapeHtml;
  var CLUB_ID_RE = /^[a-z0-9][a-z0-9-]{1,29}$/;

  /* ---------- landing ---------- */

  function renderMine() {
    var acc = AccountSession.isSignedIn() ? AccountSession.account() : null;
    var box = document.getElementById('landing-mine');
    var list = document.getElementById('landing-mine-list');
    var admin = document.getElementById('landing-admin');
    var accountCard = document.getElementById('landing-account');
    var clubs = (acc && acc.clubs) || [];
    accountCard.hidden = !!acc;
    if (!acc) {
      box.hidden = true;
      return;
    }
    list.innerHTML = clubs.map(function (m) {
      var who = (m.playerName ? m.playerName + ' · ' : '') + AccountSession.roleLabel(m.role);
      return '<li><a href="' + esc(AppConfig.pageUrl('index.html', null, m.clubId)) + '" data-keep-href>' +
        '<span>' + esc(m.clubName) + '</span><small>' + esc(who) + (m.clubStatus === 'suspended' ? ' · suspended' : '') + '</small></a></li>';
    }).join('') || '<li class="muted">Your account is not part of a club yet. Use <strong>Join another club</strong> in your account menu if you have an invite code.</li>';
    admin.hidden = !acc.isAdmin;
    box.hidden = false;
  }

  function initLanding() {
    var landing = document.getElementById('landing');
    landing.hidden = false;
    HatTip.playHero(landing.querySelector('[data-hat-tip]'));

    var last = AppConfig.lastClub();
    if (last) {
      var link = document.getElementById('landing-last-link');
      link.href = AppConfig.pageUrl('index.html', null, last.clubId);
      link.textContent = 'Reopen ' + last.name;
      document.getElementById('landing-last').hidden = false;
    }

    var form = document.getElementById('landing-open-form');
    var errorEl = document.getElementById('landing-open-error');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var id = String(form.elements.clubId.value || '').trim().toLowerCase();
      errorEl.hidden = true;
      if (!CLUB_ID_RE.test(id)) {
        errorEl.textContent = 'A club ID is 2 to 30 lowercase letters, digits or hyphens.';
        errorEl.hidden = false;
        return;
      }
      window.location.href = AppConfig.pageUrl('index.html', null, id);
    });

    document.getElementById('landing-register').addEventListener('click', function () {
      AccountSession.openRegister();
    });

    renderMine();
    window.addEventListener(AccountSession.EVENT_NAME, renderMine);
    AccountSession.ready().then(renderMine);
  }

  /* ---------- club home ---------- */

  function renderHero(club) {
    var img = document.getElementById('hero-img');
    img.src = HeroLibrary.urlForClub(club);
    document.getElementById('hero-title').textContent = club.name;
    document.getElementById('hero-kicker').textContent = '';
    var venue = document.getElementById('hero-venue');
    venue.textContent = club.venue || '';
    venue.hidden = !club.venue;
  }

  function renderNotes(club) {
    var notes = document.getElementById('club-notes');
    notes.innerHTML = Formatters.paragraphs(club.notes);
    notes.hidden = !club.notes;
    var contact = document.getElementById('club-contact');
    document.getElementById('club-contact-text').textContent = club.contact || '';
    contact.hidden = !club.contact;
  }

  function compCard(c) {
    var frames = Formatters.frameWord(c.gameType, true);
    var meta = [Formatters.compTypeLabel(c.competitionType), Formatters.gameLabel(c.gameType), 'best of ' + c.bestOf + ' ' + frames];
    // Matches that will be played: byes and an unneeded rematch final don't count.
    var total = c.matchCount != null ? c.matchCount : c.fixtureCount;
    var progress = total ? Math.min(100, Math.round((c.playedCount / total) * 100)) : 0;
    var page = c.competitionType === 'league' ? 'standings.html' : 'fixtures.html';
    return '<a class="card comp-card" href="' + esc(AppConfig.pageUrl(page, { comp: c.compId })) + '">' +
      '<h3 class="comp-card__name">' + esc(c.name) + (c.isCurrent ? ' <span class="badge">Current</span>' : '') + '</h3>' +
      '<p class="comp-card__meta">' + esc(meta.join(' · ')) + '</p>' +
      '<p class="comp-card__meta">' + c.playerCount + ' player' + (c.playerCount === 1 ? '' : 's') +
      (total ? ' · ' + c.playedCount + ' of ' + total + ' matches played' : '') + '</p>' +
      (total ? '<div class="comp-card__progress" aria-hidden="true"><span style="width:' + progress + '%"></span></div>' : '') +
      '</a>';
  }

  /** The hero kicker lists the games the club's live competitions are played at, not one fixed game. */
  function renderGames(comps) {
    var games = [];
    comps.forEach(function (c) {
      if (!c.archived && games.indexOf(c.gameType) === -1) games.push(c.gameType);
    });
    document.getElementById('hero-kicker').textContent = games.map(Formatters.gameLabel).join(' · ');
  }

  function renderCompetitions() {
    var box = document.getElementById('home-competitions');
    return ApiClient.get('getCompetitions')
      .then(function (res) {
        var comps = res.competitions || [];
        renderGames(comps);
        box.innerHTML = comps.length
          ? comps.map(compCard).join('')
          : '<p class="muted">No competitions yet.</p>';
      })
      .catch(function (err) {
        box.innerHTML = '<p class="notice notice--warn">' + esc(err.message) + '</p>';
      });
  }

  /** Approvers: a line on Home when player results are waiting. */
  function renderPending(club) {
    var el = document.getElementById('home-pending');
    if (!AccountSession.isApprover(club.clubId)) { el.hidden = true; return; }
    ApiClient.post('listPendingResults', {}).then(function (res) {
      var n = (res.fixtures || []).length;
      el.hidden = !n;
      el.innerHTML = n ? n + ' result' + (n === 1 ? ' is' : 's are') + ' waiting for approval. <a href="' + esc(AppConfig.pageUrl('approvals.html')) + '">Approvals</a>' : '';
    }).catch(function () { el.hidden = true; });
  }

  function initClub() {
    requireClub({ mainElId: 'club-home' }).then(function (res) {
      if (!res.ok) return;
      renderHero(res.club);
      renderNotes(res.club);
      renderCompetitions();
      AccountSession.ready().then(function () { renderPending(res.club); });
      window.addEventListener(AccountSession.EVENT_NAME, function () { renderPending(res.club); });
    });
  }

  /** Opened from the home-screen icon (start_url has no club): go straight to the last club. */
  function isInstalledApp() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }

  function init() {
    if (AppConfig.getClubId()) return initClub();
    var last = AppConfig.lastClub();
    var q = new URLSearchParams(window.location.search);
    var fromIcon = isInstalledApp() && !document.referrer && !q.has('start') && !q.has('invite');
    if (last && fromIcon) {
      window.location.replace(AppConfig.pageUrl('index.html', null, last.clubId));
      return;
    }
    initLanding();
  }

  return { init: init };
})();
