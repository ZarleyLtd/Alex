/**
 * Prototype (feedback-2026-12-10 item 1): a drop-in for assets/js/components/hat-tip.js that shows
 * the owner's six-frame drawing (prototypes/Alex_tip_hat_simple.svg) as the whole frame, instead of
 * the vector cartoon. Same API: HatTip.init, HatTip.mount, HatTip.playHero. Used by prototypes/index-frames.html.
 *
 * At rest it shows frame 1. Playing steps through frames 2-6 once (the source file's timing) and
 * returns to frame 1. The header copy plays once per browser session; the landing copy plays when
 * the page calls playHero. Tap, Enter or Space replays. Under prefers-reduced-motion it never plays.
 */
(function (global) {
  'use strict';

  var SOURCE = 'prototypes/Alex_tip_hat_simple.svg'; // resolved against the page's <base href="../">
  var SESSION_KEY = 'alex_hat_tipped_frames_proto';
  var SEQUENCE = [240, 240, 240, 240, 360]; // ms for frames 2-6

  var source = null;       // the parsed <svg>, once loaded
  var waiting = [];        // callbacks waiting for it
  var mounted = [];
  var headerTimer = null;

  function reducedMotion() {
    return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function load(cb) {
    if (source) { cb(); return; }
    waiting.push(cb);
    if (waiting.length > 1) return;
    fetch(SOURCE)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (text) {
        var svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
        Array.prototype.slice.call(svg.querySelectorAll('metadata, animate')).forEach(function (n) { n.remove(); });
        Array.prototype.slice.call(svg.children).forEach(function (g, i) {
          g.removeAttribute('visibility');
          g.setAttribute('class', 'fr' + (i === 0 ? ' on' : ''));
        });
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        svg.setAttribute('aria-hidden', 'true');
        source = svg;
        waiting.splice(0).forEach(function (fn) { fn(); });
      })
      .catch(function () { waiting = []; });
  }

  function mount(holder) {
    if (!holder || holder.dataset.hatTipReady) return null;
    holder.dataset.hatTipReady = '1';
    var api = { play: function () {}, ready: false };
    var pending = false;

    load(function () {
      var box = document.createElement('div');
      box.className = 'hat-frames';
      box.setAttribute('role', 'img');
      box.setAttribute('aria-label', 'Alex tips his hat. Tap to replay.');
      box.tabIndex = 0;
      box.appendChild(document.importNode(source, true));
      holder.innerHTML = '';
      holder.appendChild(box);

      var frames = box.querySelectorAll('.fr');
      var timers = [];
      function show(n) {
        frames.forEach(function (g, i) { g.classList.toggle('on', i === n); });
      }
      api.play = function () {
        if (reducedMotion()) return;
        timers.forEach(clearTimeout);
        timers = [];
        var t = 0;
        SEQUENCE.forEach(function (ms, i) {
          timers.push(setTimeout(function () { show(i + 1); }, t));
          t += ms;
        });
        timers.push(setTimeout(function () { show(0); }, t));
      };
      api.ready = true;
      box.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        api.play();
      });
      box.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); api.play(); }
      });
      if (pending) api.play();
    });

    api.playWhenReady = function () {
      if (api.ready) api.play();
      else pending = true;
    };
    return api;
  }

  function playedThisSession() {
    try { return global.sessionStorage.getItem(SESSION_KEY) === '1'; } catch (e) { return false; }
  }
  function markPlayed() {
    try { global.sessionStorage.setItem(SESSION_KEY, '1'); } catch (e) {}
  }

  function init(root) {
    (root || document).querySelectorAll('[data-hat-tip]').forEach(function (holder) {
      var m = mount(holder);
      if (m) mounted.push({ holder: holder, m: m });
    });
    if (reducedMotion() || playedThisSession()) return;
    var headers = mounted.filter(function (x) { return x.holder.getAttribute('data-hat-tip') !== 'hero'; });
    if (!headers.length) return;
    headerTimer = setTimeout(function () {
      headerTimer = null;
      headers.forEach(function (x) { x.m.playWhenReady(); });
      markPlayed();
    }, 500);
  }

  function playHero(holder) {
    if (headerTimer) { clearTimeout(headerTimer); headerTimer = null; }
    var found = mounted.filter(function (x) { return x.holder === holder; })[0];
    var m = found ? found.m : mount(holder);
    if (!m || reducedMotion()) return;
    setTimeout(m.playWhenReady, 600);
    markPlayed();
  }

  global.HatTip = { init: init, mount: mount, playHero: playHero };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); });
  else init();
})(typeof window !== 'undefined' ? window : this);
