#!/usr/bin/env node
/**
 * Read-only smoke test of the deployed alex-api Edge Function. It never writes: every check is a
 * public GET or a POST that must be refused because no account is connected.
 *
 *   node scripts/verify-api.mjs                 basic checks
 *   node scripts/verify-api.mjs --club <id>     also reads that club's competitions, players,
 *                                               fixtures, standings, top breaks and handicaps
 *
 * The function URL comes from assets/js/config/app-config.js. Exit code 1 if any check fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = fs.readFileSync(path.join(root, 'assets/js/config/app-config.js'), 'utf8');
const m = cfg.match(/apiUrl:\s*'([^']+)'/);
if (!m) {
  console.error('apiUrl not found in app-config.js');
  process.exit(1);
}
const API = m[1];
const argi = process.argv.indexOf('--club');
const club = argi > 0 ? String(process.argv[argi + 1] || '').toLowerCase() : '';

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail && !ok ? ' (' + detail + ')' : ''));
}

async function get(params) {
  const res = await fetch(API + '?' + new URLSearchParams(params));
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  return { status: res.status, body, headers: res.headers };
}

async function post(action, data, clubId) {
  const form = new URLSearchParams({ data: JSON.stringify({ action, clubId: clubId || '', data: data || {}, sessionToken: '' }) });
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  return { status: res.status, body };
}

const short = (r) => r.status + ' ' + JSON.stringify(r.body).slice(0, 160);

console.log('alex-api: ' + API);

const ping = await get({ action: 'ping' });
check('ping', ping.status === 200 && ping.body?.success === true && ping.body?.service === 'alex-api', short(ping));
check('CORS allows any origin', ping.headers.get('access-control-allow-origin') === '*', ping.headers.get('access-control-allow-origin'));

const noClub = await get({ action: 'getClub' });
check('getClub without a club gives CLUB_REQUIRED', noClub.body?.code === 'CLUB_REQUIRED', short(noClub));

const unknownClub = await get({ action: 'getClub', club: 'zz-no-such-club-' + Date.now().toString(36) });
check('unknown club gives CLUB_NOT_FOUND', unknownClub.body?.code === 'CLUB_NOT_FOUND', short(unknownClub));

const unknownAction = await get({ action: 'noSuchAction', club: club || 'x' });
check('unknown action is refused', unknownAction.body?.success === false, short(unknownAction));

for (const action of ['listClubs', 'listAccounts', 'upsertClub']) {
  const r = await post(action, {}, '');
  check(action + ' without an account is refused (401)', r.status === 401 && r.body?.success === false, short(r));
}

const badConnect = await post('connect', { handle: 'zz-nobody-' + Date.now().toString(36), password: 'wrong-password-123' }, '');
check('connect with an unknown nickname is refused', badConnect.body?.success === false, short(badConnect));

if (club) {
  const c = await get({ action: 'getClub', club });
  check('getClub ' + club, c.body?.success === true && c.body?.club?.clubId === club, short(c));
  if (c.body?.success) {
    const comps = await get({ action: 'getCompetitions', club });
    check('getCompetitions', comps.body?.success === true && Array.isArray(comps.body.competitions), short(comps));
    const players = await get({ action: 'getPlayers', club });
    check('getPlayers', players.body?.success === true && Array.isArray(players.body.players), short(players));
    for (const action of ['getSchedule', 'offerTimes', 'narrowTimes', 'agreeTime', 'cancelSchedule']) {
      const r = await post(action, { fixtureId: '00000000-0000-0000-0000-000000000000' }, club);
      check(action + ' without an account is refused (401)', r.status === 401 && r.body?.success === false, short(r));
    }
    const breaks = await get({ action: 'getTopBreaks', club });
    check('getTopBreaks', breaks.body?.success === true, short(breaks));
    const hc = await get({ action: 'getHandicaps', club });
    check('getHandicaps', hc.body?.success === true, short(hc));
    for (const comp of (comps.body?.competitions || []).slice(0, 5)) {
      const fx = await get({ action: 'getFixtures', club, comp: comp.compId });
      check('getFixtures ' + comp.name, fx.body?.success === true && Array.isArray(fx.body.fixtures), short(fx));
      if (comp.competitionType === 'league') {
        const st = await get({ action: 'getStandings', club, comp: comp.compId });
        check('getStandings ' + comp.name, st.body?.success === true, short(st));
      }
    }
  }
}

console.log(failed ? failed + ' check(s) failed' : 'all checks passed');
process.exit(failed ? 1 : 0);
