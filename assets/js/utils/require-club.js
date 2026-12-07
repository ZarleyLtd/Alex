/**
 * requireClub: lock a club page until its ?club= is known and open (ported from theGolfApp's
 * requireSociety). Shows #club-error and hides the main element when the club is missing,
 * unknown or suspended (the main admin can still open a suspended club), and adds the body
 * class `club-invalid`.
 * opts: { errorElId = 'club-error', mainElId = 'main-content' }
 * Resolves { ok: true, club } or { ok: false, code }.
 */
function requireClub(opts) {
  'use strict';
  opts = opts || {};
  var esc = Formatters.escapeHtml;
  var errorEl = document.getElementById(opts.errorElId || 'club-error');
  var mainEl = document.getElementById(opts.mainElId || 'main-content');

  function lock(code, club, detail) {
    document.body.classList.add('club-invalid');
    if (mainEl) mainEl.hidden = true;
    if (!errorEl) return { ok: false, code: code };
    var clubId = AppConfig.getClubId();
    var title = 'Could not load the club';
    var message = esc(detail || 'Something went wrong.') + ' <button type="button" class="btn btn--quiet js-club-retry">Try again</button>';
    if (code === 'CLUB_REQUIRED') {
      title = 'Which club?';
      message = 'This page belongs to a club. Open it from your club\'s link (it ends in <code>?club=</code> and the club\'s ID), or find your club on the start page.';
    } else if (code === 'CLUB_NOT_FOUND') {
      title = 'Club not found';
      message = 'There is no club with the ID <strong>' + esc(clubId) + '</strong>. Check the link you were given.';
    } else if (code === 'CLUB_SUSPENDED') {
      title = 'Club closed for now';
      message = '<strong>' + esc(club ? club.name : clubId) + '</strong> is suspended at the moment. Ask your club admin.';
    }
    var t = errorEl.querySelector('.club-error__title');
    var m = errorEl.querySelector('.club-error__message');
    if (t) t.textContent = title;
    if (m) m.innerHTML = message;
    var retry = errorEl.querySelector('.js-club-retry');
    if (retry) retry.addEventListener('click', function () { window.location.reload(); });
    errorEl.hidden = false;
    document.title = title + ' · Alex';
    return { ok: false, code: code };
  }

  return AppConfig.init().then(function (club) {
    if (!club) {
      var err = AppConfig.clubError || { code: 'CLUB_NOT_FOUND' };
      var known = err.code === 'CLUB_REQUIRED' || err.code === 'CLUB_NOT_FOUND';
      return lock(known ? err.code : 'ERROR', null, err.message);
    }
    var isMainAdmin = typeof AccountSession !== 'undefined' && AccountSession.isAdmin();
    if (club.status === 'suspended' && !isMainAdmin) return lock('CLUB_SUSPENDED', club);

    document.body.classList.remove('club-invalid');
    if (errorEl) errorEl.hidden = true;
    if (mainEl) mainEl.hidden = false;
    if (typeof SiteNav !== 'undefined') SiteNav.setClub(club);
    if (club.status === 'suspended' && mainEl && !mainEl.querySelector('.club-suspended-note')) {
      var note = document.createElement('p');
      note.className = 'notice notice--warn club-suspended-note';
      note.textContent = 'This club is suspended. Only the main admin can see it until it is made active again.';
      mainEl.insertBefore(note, mainEl.firstChild);
    }
    return { ok: true, club: club };
  });
}
