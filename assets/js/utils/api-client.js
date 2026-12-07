/**
 * Calls to the alex-api Edge Function (contract: docs/API.md).
 *
 * Reads:  ApiClient.get(action, params?, clubId?)   GET ?action=&club=&... with no custom headers
 * Writes: ApiClient.post(action, data?, clubId?)    POST form field `data` = JSON
 *         { action, clubId, data, sessionToken }   (CORS-simple, no preflight)
 *
 * Both resolve with the response body ({ success: true, ... }) or reject with an Error carrying
 * .code (the server's code, or NETWORK) and .status. An AUTH_REQUIRED answer drops the stored
 * session so the header shows Connect again.
 */
var ApiClient = (function () {
  'use strict';

  var NETWORK_MESSAGE = 'Could not reach the server. Check your connection and try again.';

  function networkError() {
    var e = new Error(NETWORK_MESSAGE);
    e.code = 'NETWORK';
    return e;
  }

  function read(response) {
    return response.text().then(function (text) {
      var body = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch (e) {
        body = null;
      }
      if (body && body.success) return body;
      var err = new Error((body && body.error) || ('The server answered ' + response.status));
      err.code = (body && body.code) || (response.status >= 500 ? 'SERVER_ERROR' : '');
      err.status = response.status;
      throw err;
    });
  }

  function currentClub(clubId) {
    if (clubId !== undefined && clubId !== null) return String(clubId);
    return typeof AppConfig !== 'undefined' ? AppConfig.getClubId() : '';
  }

  function get(action, params, clubId) {
    var q = new URLSearchParams();
    q.set('action', action);
    var club = currentClub(clubId);
    if (club) q.set('club', club);
    if (params) {
      Object.keys(params).forEach(function (k) {
        if (params[k] !== undefined && params[k] !== null && params[k] !== '') q.set(k, params[k]);
      });
    }
    return fetch(AppConfig.apiUrl + '?' + q.toString(), { method: 'GET', cache: 'no-store' })
      .catch(function () { throw networkError(); })
      .then(read);
  }

  function post(action, data, clubId) {
    var token = typeof AccountSession !== 'undefined' ? AccountSession.token() : '';
    var body = new URLSearchParams();
    body.append('data', JSON.stringify({
      action: action,
      clubId: currentClub(clubId),
      data: data || {},
      sessionToken: token
    }));
    return fetch(AppConfig.apiUrl, { method: 'POST', body: body })
      .catch(function () { throw networkError(); })
      .then(read)
      .catch(function (err) {
        if (err.code === 'AUTH_REQUIRED' && token && action !== 'whoAmI' && typeof AccountSession !== 'undefined') {
          AccountSession.expire();
        }
        throw err;
      });
  }

  return { get: get, post: post };
})();
