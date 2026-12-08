/* TEMPORARY capture test for docs/plans/feedback-reports.md (phase 0). Loaded by main.js only after
   ?capturetest=1 (?capturetest=0 turns it off). Remove this file and the main.js loader after the test. */
(function () {
  'use strict';

  var LIB = 'assets/js/vendor/modern-screenshot.js';
  var MAX_W = 1280;
  var TARGET = 110 * 1024;
  var libPromise = null;

  function loadLib() {
    if (window.modernScreenshot) return Promise.resolve(window.modernScreenshot);
    if (libPromise) return libPromise;
    libPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = LIB;
      s.onload = function () { resolve(window.modernScreenshot); };
      s.onerror = function () { libPromise = null; reject(new Error('Library failed to load')); };
      document.head.appendChild(s);
    });
    return libPromise;
  }

  function bg() {
    var b = getComputedStyle(document.body).backgroundColor;
    if (b && b !== 'rgba(0, 0, 0, 0)' && b !== 'transparent') return b;
    var h = getComputedStyle(document.documentElement).backgroundColor;
    return (h && h !== 'rgba(0, 0, 0, 0)') ? h : '#ffffff';
  }

  function skip(node) {
    return !(node.nodeType === 1 && (node.hasAttribute('data-spike') ||
      (node.classList && (node.classList.contains('working-indicator') || node.classList.contains('brief-message')))));
  }

  /**
   * Mark what the copy loses: sticky elements that are stuck (with the offset that puts them where
   * they are on screen) and boxes scrolled inside the page (with their scroll offsets).
   */
  function markStuck() {
    var marked = [];
    var all = document.body.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.scrollLeft || el.scrollTop) {
        el.setAttribute('data-fb-scroll', el.scrollLeft + ' ' + el.scrollTop);
        marked.push(el);
      }
      if (getComputedStyle(el).position !== 'sticky') continue;
      var stuck = el.getBoundingClientRect().top;
      var prev = el.style.position;
      el.style.position = 'static';
      var natural = el.getBoundingClientRect().top;
      el.style.position = prev;
      var off = Math.round(stuck - natural);
      if (off) {
        el.setAttribute('data-fb-stick', String(off));
        marked.push(el);
      }
    }
    return marked;
  }

  function toJpeg(canvas) {
    var c = canvas;
    if (c.width > MAX_W) {
      var r = MAX_W / c.width;
      var d = document.createElement('canvas');
      d.width = MAX_W;
      d.height = Math.round(c.height * r);
      d.getContext('2d').drawImage(c, 0, 0, d.width, d.height);
      c = d;
    }
    var q = 0.85, url = '', bytes = 0;
    for (; q >= 0.4; q -= 0.1) {
      url = c.toDataURL('image/jpeg', q);
      bytes = Math.round((url.length - 23) * 3 / 4);
      if (bytes <= TARGET) break;
    }
    return { url: url, bytes: bytes, quality: Math.round(q * 100) / 100, w: c.width, h: c.height };
  }

  function capture(mode, scale) {
    mode = mode || 'shift';
    scale = scale || 1;
    var t0 = performance.now();
    var vw = document.documentElement.clientWidth;
    var vh = window.innerHeight;
    var sy = window.scrollY;
    var sx = window.scrollX;
    var marked = [];
    var tLib;
    return loadLib().then(function (lib) {
      tLib = performance.now() - t0;
      var opts = { scale: scale, backgroundColor: bg(), filter: skip, timeout: 8000 };
      if (mode === 'crop') {
        return lib.domToCanvas(document.body, opts).then(function (full) {
          var c = document.createElement('canvas');
          c.width = vw;
          c.height = vh;
          c.getContext('2d').drawImage(full, sx, sy, vw, vh, 0, 0, vw, vh);
          return c;
        });
      }
      marked = markStuck();
      opts.width = vw;
      opts.height = vh;
      opts.style = { marginTop: (-sy) + 'px', marginLeft: (-sx) + 'px' };
      opts.onCloneNode = function (root) {
        if (!root.querySelectorAll) return;
        // SMIL animations restart at frame 0 in the copy: show the JP logo's PNG instead.
        var logos = root.querySelectorAll('.jp-logo svg');
        for (var k = 0; k < logos.length; k++) {
          var im = document.createElement('img');
          im.src = 'assets/icons/jpLogo-white-rotated-2000.png';
          im.width = 37; im.height = 22; im.alt = '';
          logos[k].replaceWith(im);
        }
        var list = root.querySelectorAll('[data-fb-stick]');
        for (var i = 0; i < list.length; i++) {
          var n = list[i];
          n.style.setProperty('position', 'relative', 'important');
          n.style.setProperty('top', n.getAttribute('data-fb-stick') + 'px', 'important');
          n.removeAttribute('data-fb-stick');
        }
        // A box scrolled inside the page: clip it and shift every child, absolute ones included.
        var boxes = root.querySelectorAll('[data-fb-scroll]');
        for (var b = 0; b < boxes.length; b++) {
          var box = boxes[b];
          var xy = box.getAttribute('data-fb-scroll').split(' ');
          box.removeAttribute('data-fb-scroll');
          box.style.setProperty('overflow', 'hidden', 'important');
          var shift = 'translate(' + (-xy[0]) + 'px, ' + (-xy[1]) + 'px)';
          for (var c = box.firstElementChild; c; c = c.nextElementSibling) {
            var t = c.style.transform;
            c.style.setProperty('transform', shift + (t && t !== 'none' ? ' ' + t : ''), 'important');
          }
        }
      };
      return lib.domToCanvas(document.body, opts);
    }).then(function (canvas) {
      marked.forEach(function (el) { el.removeAttribute('data-fb-stick'); el.removeAttribute('data-fb-scroll'); });
      var tDraw = performance.now() - t0;
      var j = toJpeg(canvas);
      return {
        dataUrl: j.url,
        stats: {
          mode: mode + (scale !== 1 ? '@' + scale + 'x' : ''),
          page: document.body.getAttribute('data-page') || '',
          url: location.pathname + location.search,
          viewport: vw + 'x' + vh,
          dpr: window.devicePixelRatio,
          scrollY: Math.round(sy),
          dialogs: document.querySelectorAll('[role="dialog"][aria-modal="true"]').length,
          libMs: Math.round(tLib),
          drawMs: Math.round(tDraw),
          totalMs: Math.round(performance.now() - t0),
          bytes: j.bytes,
          quality: j.quality,
          image: j.w + 'x' + j.h,
          ua: navigator.userAgent
        }
      };
    }, function (err) {
      marked.forEach(function (el) { el.removeAttribute('data-fb-stick'); el.removeAttribute('data-fb-scroll'); });
      throw err;
    });
  }

  function dataUrlToFile(url, name) {
    var b = atob(url.split(',')[1]);
    var a = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return new File([a], name, { type: 'image/jpeg' });
  }

  function showPreview(result, name) {
    var s = result.stats;
    var o = document.createElement('div');
    o.setAttribute('data-spike', '');
    o.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.88);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px;gap:10px;color:#fff;font:14px system-ui;text-align:center';
    o.innerHTML = '<div>' + s.mode + ' · ' + s.totalMs + ' ms (library ' + s.libMs + ' ms) · ' + Math.round(s.bytes / 1024) + ' KB · ' + s.image + '</div>' +
      '<img style="max-width:100%;max-height:72vh;border:2px solid #fff;object-fit:contain" alt="">' +
      '<div style="display:flex;gap:12px"><button type="button" data-share style="padding:10px 18px;font:inherit">Share</button>' +
      '<button type="button" data-close style="padding:10px 18px;font:inherit">Close</button></div>';
    o.querySelector('img').src = result.dataUrl;
    o.querySelector('[data-close]').addEventListener('click', function () { o.remove(); });
    o.querySelector('[data-share]').addEventListener('click', function () {
      var file = dataUrlToFile(result.dataUrl, name + '.jpg');
      var text = JSON.stringify(s);
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: name, text: text }).catch(function () {});
      } else {
        var a = document.createElement('a');
        a.href = result.dataUrl;
        a.download = name + '.jpg';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    });
    document.body.appendChild(o);
  }

  function addButton() {
    var b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-spike', '');
    b.textContent = '📷';
    b.title = 'Capture test';
    b.style.cssText = 'position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:99998;width:48px;height:48px;border-radius:50%;border:2px solid #fff;background:#b8860b;font-size:22px;box-shadow:0 2px 8px rgba(0,0,0,.4);opacity:.85';
    var busy = false;
    b.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (busy) return;
      busy = true;
      b.textContent = '…';
      var name = (document.body.getAttribute('data-page') || 'page') + '-' + (window.innerWidth < 700 ? 'phone' : 'wide');
      var scale = window.devicePixelRatio > 1 && window.innerWidth < 700 ? 2 : 1;
      capture('shift', scale).then(function (r) { showPreview(r, name + '-' + Date.now()); }).catch(function (e) {
        alert('Capture failed: ' + (e && e.message ? e.message : e));
      }).then(function () { busy = false; b.textContent = '📷'; });
    }, true);
    document.body.appendChild(b);
  }

  window.CaptureSpike = { capture: capture };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton);
  else addButton();
})();
