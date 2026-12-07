/**
 * Hat-tip: an original cartoon of a young Alex (about 1982) tipping his fedora.
 * Not traced from any photograph. Styles: assets/css/hat-tip.css. Prototype: prototypes/hat-tip.html.
 *
 * Markup: <span data-hat-tip="header"></span> or <div data-hat-tip="hero"></div>.
 *   header: plays once per browser session.
 *   hero:   plays when the page calls HatTip.playHero(holder) (which skips the header copy).
 * Tap (or Enter / Space) replays. Under prefers-reduced-motion it stays on the still frame.
 */
(function (global) {
  'use strict';

  var SESSION_KEY = 'alex_hat_tipped';
  var counter = 0;

  function svg(s, label) {
    return '' +
      '<svg class="hat-tip" viewBox="0 0 400 400" role="img" aria-label="' + label + '" tabindex="0" focusable="true">' +
      '<defs>' +
      '<radialGradient id="ht-baize-' + s + '" cx="50%" cy="42%" r="62%"><stop offset="0" stop-color="#22914f"/><stop offset="1" stop-color="#083d22"/></radialGradient>' +
      '<linearGradient id="ht-rim-' + s + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2c25a"/><stop offset="1" stop-color="#8a6a14"/></linearGradient>' +
      '<clipPath id="ht-clip-' + s + '"><circle cx="200" cy="200" r="186"/></clipPath>' +
      '</defs>' +
      '<circle cx="200" cy="200" r="198" fill="url(#ht-rim-' + s + ')"/>' +
      '<circle cx="200" cy="200" r="190" fill="#3b170c"/>' +
      '<g clip-path="url(#ht-clip-' + s + ')">' +
      '<rect width="400" height="400" fill="url(#ht-baize-' + s + ')"/>' +
      // 'Hurricane' swirl
      '<g class="swirl" fill="none" stroke="#fff" stroke-linecap="round">' +
      '<path d="M200,58 A142,142 0 0 1 342,200" stroke-width="9"/>' +
      '<path d="M200,342 A142,142 0 0 1 58,200" stroke-width="9"/>' +
      '<path d="M200,96 A104,104 0 0 1 304,200" stroke-width="6"/>' +
      '<path d="M200,304 A104,104 0 0 1 96,200" stroke-width="6"/>' +
      '</g>' +
      // Torso: shirt, waistcoat, collar, bow tie
      '<path d="M30,400 C40,345 110,318 200,314 C290,318 360,345 370,400 Z" fill="#f4f1ea"/>' +
      '<path d="M86,400 C92,358 122,330 162,318 L200,400 Z" fill="#2b2420"/>' +
      '<path d="M314,400 C308,358 278,330 238,318 L200,400 Z" fill="#2b2420"/>' +
      '<circle cx="187" cy="374" r="3.5" fill="#c9a227"/>' +
      '<circle cx="213" cy="374" r="3.5" fill="#c9a227"/>' +
      '<path d="M182,262 L182,318 C192,324 208,324 218,318 L218,262 Z" fill="#e2ad88"/>' +
      '<path d="M180,306 L160,326 L196,322 Z" fill="#fff" stroke="#d9d2c3" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M220,306 L240,326 L204,322 Z" fill="#fff" stroke="#d9d2c3" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M200,320 L176,309 L178,333 Z M200,320 L224,309 L222,333 Z" fill="#b3202a"/>' +
      '<rect x="194" y="313" width="12" height="14" rx="3" fill="#8a1620"/>' +
      // Head: early-80s hair, young face
      '<g class="head">' +
      '<path d="M137,170 C129,112 271,112 263,170 C269,198 267,226 261,244 C257,256 249,261 243,255 L157,255 C151,261 143,256 139,244 C133,226 131,198 137,170 Z" fill="#4a2c1a"/>' +
      '<path d="M140,238 C136,250 130,256 122,256 C130,248 134,242 136,232 Z" fill="#4a2c1a"/>' +
      '<path d="M147,249 C145,259 140,265 133,267 C140,259 142,253 143,245 Z" fill="#4a2c1a"/>' +
      '<path d="M260,238 C264,250 270,256 278,256 C270,248 266,242 264,232 Z" fill="#4a2c1a"/>' +
      '<path d="M253,249 C255,259 260,265 267,267 C260,259 258,253 257,245 Z" fill="#4a2c1a"/>' +
      '<ellipse cx="152" cy="229" rx="7" ry="11" fill="#e6b48f"/>' +
      '<ellipse cx="248" cy="229" rx="7" ry="11" fill="#e6b48f"/>' +
      '<path d="M156,184 C154,214 157,244 168,264 C178,280 190,288 200,288 C210,288 222,280 232,264 C243,244 246,214 244,184 C228,172 172,172 156,184 Z" fill="#f0c3a0"/>' +
      '<ellipse cx="172" cy="245" rx="9" ry="5" fill="#e8907a" opacity=".35"/>' +
      '<ellipse cx="228" cy="245" rx="9" ry="5" fill="#e8907a" opacity=".35"/>' +
      '<path d="M157,178 C146,194 144,214 149,230 C154,217 160,204 173,192 Z" fill="#4a2c1a"/>' +
      '<path d="M243,178 C254,194 256,214 251,230 C246,217 240,204 227,192 Z" fill="#4a2c1a"/>' +
      '<path d="M152,172 L248,172 L248,186 C240,198 226,192 216,200 C206,190 192,200 180,193 C170,199 160,195 152,186 Z" fill="#4a2c1a"/>' +
      '<path d="M168,188 C180,182 194,184 204,190" stroke="#6e4429" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M152,196 C149,208 149,218 151,226" stroke="#6e4429" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
      '<path class="brow-l" d="M171,206 C178,201 187,201 193,204" stroke="#3a2414" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      '<path d="M207,203 C213,199 222,199 229,204" stroke="#3a2414" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      '<g class="eye-l">' +
      '<ellipse cx="182" cy="217" rx="10" ry="6.5" fill="#fff"/>' +
      '<circle cx="183.5" cy="218" r="4.4" fill="#3b2614"/>' +
      '<circle cx="185.2" cy="216.4" r="1.4" fill="#fff"/>' +
      '<path d="M171,215 C177,208.5 188,208.5 193,214" stroke="#2a1a10" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
      '</g>' +
      '<g class="eye-r">' +
      '<ellipse cx="218" cy="217" rx="10" ry="6.5" fill="#fff"/>' +
      '<circle cx="219.5" cy="218" r="4.4" fill="#3b2614"/>' +
      '<circle cx="221.2" cy="216.4" r="1.4" fill="#fff"/>' +
      '<path d="M207,214 C212,208.5 223,208.5 229,215" stroke="#2a1a10" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
      '</g>' +
      '<path d="M202,216 C201,227 198,235 196,240 C199,244 205,244 209,241" stroke="#d29572" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path class="smirk" d="M185,261 C195,266 207,265 218,257" stroke="#8a4632" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      '<g class="grin">' +
      '<path d="M183,257 C193,272 210,273 221,255 C209,262 195,263 183,257 Z" fill="#6b2f22"/>' +
      '<path d="M187,259 C197,263 208,263 217,258 L216,261 C206,266 196,266 188,262 Z" fill="#fff"/>' +
      '</g>' +
      '</g>' +
      // Fedora, tilted a touch
      '<g class="hat"><g transform="rotate(-5 200 170)">' +
      '<path d="M106,178 C140,158 260,158 294,178 C288,191 250,194 200,196 C150,194 112,191 106,178 Z" fill="#2b2b30"/>' +
      '<path d="M112,181 C150,191 250,191 288,181" stroke="#4a4a52" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
      '<path d="M142,172 C140,140 146,108 160,96 C170,88 184,86 200,96 C216,86 230,88 240,96 C254,108 260,140 258,172 Z" fill="#34343a"/>' +
      '<path d="M163,104 C157,122 157,142 162,152 C168,138 170,120 168,104 Z" fill="#26262b"/>' +
      '<path d="M237,104 C243,122 243,142 238,152 C232,138 230,120 232,104 Z" fill="#26262b"/>' +
      '<path d="M150,148 C148,130 152,112 160,102" stroke="#55555d" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '<path d="M142,150 C170,158 230,158 258,150 L258,170 C230,177 170,177 142,170 Z" fill="#b3202a"/>' +
      '</g></g>' +
      // Arm and hand, out of frame until it plays
      '<g class="arm">' +
      '<path d="M137,204 C126,252 102,332 66,432 L134,442 C150,342 161,262 169,198 Z" fill="#f4f1ea"/>' +
      '<path d="M160,232 C152,300 140,360 126,432" stroke="#d9d2c3" stroke-width="3" fill="none"/>' +
      '<path d="M136,206 L169,198 L167,216 L133,224 Z" fill="#e4ddd0"/>' +
      '<circle cx="151" cy="213" r="3" fill="#c9a227"/>' +
      '<path d="M133,188 C130,174 145,166 158,170 C169,173 172,186 168,197 C164,208 151,212 142,208 C135,204 134,196 133,188 Z" fill="#f0c3a0" stroke="#c98a66" stroke-width="2"/>' +
      '<path d="M142,174 C147,181 147,191 143,198 M151,171 C156,179 156,190 152,199 M160,173 C164,180 164,188 161,195" stroke="#c98a66" stroke-width="2" fill="none" stroke-linecap="round"/>' +
      '</g>' +
      '</g>' +
      '</svg>';
  }

  function reducedMotion() {
    return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function mount(holder) {
    if (!holder || holder.dataset.hatTipReady) return null;
    holder.dataset.hatTipReady = '1';
    counter += 1;
    holder.innerHTML = svg('h' + counter, 'Alex tips his hat. Tap to replay.');
    var el = holder.querySelector('svg');
    function play() {
      if (reducedMotion()) return;
      el.classList.remove('play');
      void el.getBoundingClientRect(); // restart the CSS animations
      el.classList.add('play');
    }
    el.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      play();
    });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        play();
      }
    });
    return { el: el, play: play };
  }

  function playedThisSession() {
    try {
      return global.sessionStorage.getItem(SESSION_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function markPlayed() {
    try {
      global.sessionStorage.setItem(SESSION_KEY, '1');
    } catch (e) {}
  }

  var mounted = [];
  var headerTimer = null;

  /** Mount every holder (still frame); the header copy plays once per session. */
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
      headers.forEach(function (x) { x.m.play(); });
      markPlayed();
    }, 500);
  }

  /** Play a hero copy (the landing page) instead of the header copy. */
  function playHero(holder) {
    if (headerTimer) {
      clearTimeout(headerTimer);
      headerTimer = null;
    }
    var found = mounted.filter(function (x) { return x.holder === holder; })[0];
    var m = found ? found.m : mount(holder);
    if (!m || reducedMotion()) return;
    setTimeout(m.play, 600);
    markPlayed();
  }

  global.HatTip = { init: init, mount: mount, playHero: playHero };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); });
  else init();
})(typeof window !== 'undefined' ? window : this);
