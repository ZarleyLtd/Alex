/**
 * Keep ?club=<id> when moving between app pages: rewrites relative .html links so they carry the
 * current club. Links marked data-keep-href are left alone (for example "Open another club").
 * For markup added later, call PreserveClub.apply(rootEl).
 */
var PreserveClub = (function () {
  'use strict';

  function apply(root) {
    var clubId = AppConfig.getClubId();
    if (!clubId) return;
    (root || document).querySelectorAll('a[href]:not([data-keep-href])').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      if (!href || /^([a-z]+:|\/\/|#|\?)/i.test(href)) return;
      var parts = href.split('#');
      var path = parts[0].split('?')[0];
      if (!/\.html$/i.test(path)) return;
      var q = new URLSearchParams(parts[0].split('?')[1] || '');
      if (q.get('club')) return;
      q.set('club', clubId);
      a.setAttribute('href', path + '?' + q.toString() + (parts[1] ? '#' + parts[1] : ''));
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { apply(); });
  else apply();

  return { apply: apply };
})();
