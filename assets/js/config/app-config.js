/**
 * Alex app configuration and the current club.
 * The function URL lives only here. Every page except the landing page needs ?club=<id>.
 * AppConfig.init() loads the club once per page (cached a few minutes per tab) and remembers
 * the last active club for the landing page and the installed app.
 */
var AppConfig = {
  apiUrl: 'https://yzyipxvlsoxfphwobfkb.supabase.co/functions/v1/alex-api',

  clubCacheKeyPrefix: 'alex_club_',
  lastClubKey: 'alex_last_club',
  lastClubNameKey: 'alex_last_club_name',
  CLUB_CACHE_MS: 5 * 60 * 1000,

  /** Pages that take ?club=. Links to these keep the club (utils/preserve-club-param.js). */
  clubPages: ['index.html', 'standings.html', 'fixtures.html', 'results.html', 'competitions.html', 'players.html', 'approvals.html',
    'top-breaks.html', 'handicaps.html', 'rules.html', 'player.html', 'fees.html', 'club-settings.html', 'club-accounts.html', 'manage-fixtures.html', 'master-clubs.html', 'master-accounts.html'],

  club: null,
  clubError: null,
  _initPromise: null,

  parseClubIdFromQuery: function () {
    var v = new URLSearchParams(window.location.search || '').get('club');
    return v ? String(v).trim().toLowerCase() : '';
  },

  getClubId: function () {
    return this.parseClubIdFromQuery();
  },

  getClubName: function () {
    return this.club ? this.club.name : '';
  },

  /**
   * Load the current club. Resolves with the club or null; never rejects.
   * On failure clubError is { code, message } (CLUB_REQUIRED, CLUB_NOT_FOUND, NETWORK, ...).
   */
  init: function () {
    if (this._initPromise) return this._initPromise;
    var self = this;
    var clubId = this.getClubId();
    if (!clubId) {
      this.clubError = { code: 'CLUB_REQUIRED', message: 'No club chosen' };
      this._initPromise = Promise.resolve(null);
      return this._initPromise;
    }
    var cached = this._readCache(clubId);
    if (cached) {
      this._accept(cached);
      this._initPromise = Promise.resolve(cached);
      return this._initPromise;
    }
    this._initPromise = ApiClient.get('getClub', {}, clubId)
      .then(function (res) {
        self._accept(res.club);
        self._writeCache(res.club);
        return res.club;
      })
      .catch(function (err) {
        self.club = null;
        self.clubError = { code: (err && err.code) || 'NETWORK', message: (err && err.message) || 'Could not load the club' };
        return null;
      });
    return this._initPromise;
  },

  /** Replace the cached club after an edit (club settings, main admin changes). */
  setClub: function (club) {
    if (!club) return;
    if (club.clubId === this.getClubId()) this._accept(club);
    this._writeCache(club);
  },

  forgetClub: function (clubId) {
    try {
      sessionStorage.removeItem(this.clubCacheKeyPrefix + clubId);
    } catch (e) {}
  },

  /** { clubId, name } of the last active club opened on this device, or null. */
  lastClub: function () {
    try {
      var id = localStorage.getItem(this.lastClubKey);
      return id ? { clubId: id, name: localStorage.getItem(this.lastClubNameKey) || id } : null;
    } catch (e) {
      return null;
    }
  },

  /** URL of an app page for the current club (or the given one), with extra query params. */
  pageUrl: function (page, params, clubId) {
    var q = new URLSearchParams();
    var cid = clubId || this.getClubId();
    if (cid) q.set('club', cid);
    if (params) {
      Object.keys(params).forEach(function (k) {
        if (params[k] !== undefined && params[k] !== null && params[k] !== '') q.set(k, params[k]);
      });
    }
    var s = q.toString();
    return page + (s ? '?' + s : '');
  },

  _accept: function (club) {
    this.club = club;
    this.clubError = null;
    if (club && club.status === 'active') {
      try {
        localStorage.setItem(this.lastClubKey, club.clubId);
        localStorage.setItem(this.lastClubNameKey, club.name);
      } catch (e) {}
    }
  },

  _readCache: function (clubId) {
    try {
      var raw = sessionStorage.getItem(this.clubCacheKeyPrefix + clubId);
      var parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.club && parsed.club.clubId === clubId && Date.now() - parsed.at < this.CLUB_CACHE_MS) {
        return parsed.club;
      }
    } catch (e) {}
    return null;
  },

  _writeCache: function (club) {
    try {
      sessionStorage.setItem(this.clubCacheKeyPrefix + club.clubId, JSON.stringify({ at: Date.now(), club: club }));
    } catch (e) {}
  }
};
