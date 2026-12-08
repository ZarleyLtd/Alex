/**
 * Site chrome: the Menu toggle (narrow screens), the active menu item, the club name beside the
 * wordmark, and the footer's back-to-top button.
 */
var SiteNav = (function () {
  'use strict';

  function toggleBtn() {
    return document.querySelector('.navbar__toggle');
  }

  function setOpen(open) {
    var btn = toggleBtn();
    var header = document.querySelector('.js-header');
    if (!btn || !header) return;
    btn.classList.toggle('is-active', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    header.classList.toggle('menu-open', open);
  }

  function close() {
    setOpen(false);
  }

  function markActive() {
    var file = (window.location.pathname || '').replace(/^.*\//, '') || 'index.html';
    document.querySelectorAll('.navbar__menu a[href]').forEach(function (a) {
      var target = (a.getAttribute('href') || '').split('?')[0].split('#')[0];
      var li = a.closest('li');
      // "Open another club" also points at index.html; it is never the current page.
      if (li) li.classList.toggle('active', target === file && !a.hasAttribute('data-keep-href'));
    });
  }

  /** Show the club's name beside the wordmark and in the tab title. */
  function setClub(club) {
    if (!club) return;
    document.querySelectorAll('.js-club-name').forEach(function (el) {
      el.textContent = club.shortName || club.name;
      el.title = club.name;
    });
    var page = document.body && document.body.getAttribute('data-title');
    document.title = (page ? page + ' · ' : '') + club.name + ' · Alex';
  }

  function init() {
    document.body.classList.toggle('no-club', !AppConfig.getClubId());
    var btn = toggleBtn();
    if (btn) {
      btn.addEventListener('click', function () {
        setOpen(!btn.classList.contains('is-active'));
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') close();
    });
    document.addEventListener('click', function (e) {
      var header = document.querySelector('.js-header');
      if (header && header.classList.contains('menu-open') && !header.contains(e.target)) close();
    });
    document.querySelectorAll('.navbar__menu a').forEach(function (a) {
      a.addEventListener('click', close);
    });
    var top = document.getElementById('backToTop');
    if (top) {
      top.addEventListener('click', function () {
        var smooth = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
      });
    }
    markActive();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  return { close: close, setClub: setClub, markActive: markActive };
})();
