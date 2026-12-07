/**
 * Small display helpers shared by pages.
 */
var Formatters = (function () {
  'use strict';

  var GAME_LABELS = {
    snooker: 'Snooker',
    'pool-8': '8-ball pool',
    'pool-9': '9-ball pool',
    'pool-10': '10-ball pool',
    blackball: 'Blackball'
  };

  var COMP_TYPE_LABELS = {
    league: 'League',
    knockout: 'Knockout',
    'double-eliminator': 'Double elimination'
  };

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function gameLabel(gameType) {
    return GAME_LABELS[gameType] || gameType || '';
  }

  function compTypeLabel(type) {
    return COMP_TYPE_LABELS[type] || type || '';
  }

  /** Snooker counts frames; pool games count racks. */
  function isPool(gameType) {
    return !!gameType && gameType !== 'snooker';
  }

  function frameWord(gameType, plural) {
    var w = isPool(gameType) ? 'rack' : 'frame';
    return plural ? w + 's' : w;
  }

  /** "3 of 5", or "3 (no limit)" when max is 0. */
  function limitText(used, max) {
    return max ? used + ' of ' + max : used + ' (no limit)';
  }

  /** Plain text to paragraphs, escaped. Blank lines split paragraphs; single newlines become <br>. */
  function paragraphs(text) {
    var t = String(text || '').trim();
    if (!t) return '';
    return t.split(/\n\s*\n/).map(function (p) {
      return '<p>' + escapeHtml(p).replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  function formatDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  return {
    GAME_LABELS: GAME_LABELS,
    escapeHtml: escapeHtml,
    gameLabel: gameLabel,
    compTypeLabel: compTypeLabel,
    isPool: isPool,
    frameWord: frameWord,
    limitText: limitText,
    paragraphs: paragraphs,
    formatDate: formatDate
  };
})();
