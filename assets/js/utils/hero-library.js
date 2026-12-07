/**
 * The bundled hero images (original illustrations in assets/images/heroes/).
 * A club shows its uploaded photo when it has one, else its library choice, else the default.
 */
var HeroLibrary = (function () {
  'use strict';

  var DEFAULT_KEY = 'baize';
  var ITEMS = [
    { key: 'baize', label: 'Baize and the D', src: 'assets/images/heroes/baize.svg' },
    { key: 'pack', label: 'The pack', src: 'assets/images/heroes/pack.svg' },
    { key: 'pocket', label: 'Middle pocket', src: 'assets/images/heroes/pocket.svg' },
    { key: 'lights', label: 'Under the lights', src: 'assets/images/heroes/lights.svg' },
    { key: 'nine-ball', label: 'Nine-ball rack', src: 'assets/images/heroes/nine-ball.svg' },
    { key: 'eight-ball', label: 'Eight-ball rack', src: 'assets/images/heroes/eight-ball.svg' }
  ];

  function find(key) {
    for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].key === key) return ITEMS[i];
    return null;
  }

  function srcFor(key) {
    return (find(key) || find(DEFAULT_KEY)).src;
  }

  /** The image a club shows: its upload, else its library choice, else the default. */
  function urlForClub(club) {
    if (club && club.heroUrl) return club.heroUrl;
    return srcFor(club && club.heroKey);
  }

  return { DEFAULT_KEY: DEFAULT_KEY, items: ITEMS, find: find, srcFor: srcFor, urlForClub: urlForClub };
})();
