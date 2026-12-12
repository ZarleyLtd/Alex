# Build plan: Find a time (feedback-2026-12-12 item 5)

From report 83f9b862 (idea, fixtures, 12 Dec 2026 12:40, mrjohnpower). The design is settled in `prototypes/scheduler.html`; this plan builds it into the app. Commits name it as `feedback-2026-12-12 item 5` (with the phase, e.g. `item 5b`).

| Phase | What | Size |
|---|---|---|
| [5a](#5a-schema) | Schema: opening hours, match time, schedules | S |
| [5b](#5b-server-actions) | Server actions (`schedule.ts`) | M |
| [5c](#5c-club-settings-opening-hours) | Club settings: opening hours | S |
| [5d](#5d-match-time-everywhere-a-date-shows) | Match time wherever a date shows | S |
| [5e](#5e-the-find-a-time-dialog) | The Find a time dialog, its button, the link, "your turn" badges | L |
| [5f](#5f-docs-help-cache-checks) | Docs, help, cache, checks | S |

Overall: L (two to three days).

## The design (settled)

- **Who:** only the two players of a match, signed in (as for entering a result). Club admins and approvers can see how far it has got but don't choose; they still set dates on Manage fixtures.
- **When:** a match with both players and no result yet, in a club that has turned the feature on.
- **Grid:** the next 14 days (from today, in the club's local time), hourly blocks from the earliest opening to the latest closing hour, half width, current height. Hours when the club is closed (per weekday, Club settings) are striped and can't be offered. Past hours today can't be offered.
- **First offer:** either player taps hours free (green) or maybe (orange) and shares the link.
- **Narrowing down:** the other player ticks times from the latest list only. **One** tick agrees it. **Several** (at least 2, fewer than offered) go back to the other player, who does the same, until someone ticks a single time. Ruled-out times are crossed out and say so when tapped.
- **Suggest other times:** instead of ticking, the one whose turn it is offers a fresh list (any open hours, including ruled-out ones); the other player then chooses from that.
- **Agreed:** the time becomes the match's date and time (`match_date`, new `match_time`), shown on Fixtures, Home, Results and the player page.
- **Passing it on:** each turn ends with a share sheet (the phone's share menu where there is one, else WhatsApp `https://wa.me/?text=…`, plus Copy link). There are no in-app notifications; instead a "Your turn to pick a time" badge shows on the player's match on Fixtures and Home.

## Decisions made in this plan (change any of them before building)

1. **Off until a club admin turns it on:** Club settings gets "Players can arrange match times" with the opening hours. The hours start filled in as 12:00 to 23:00 every day.
2. **The link carries the fixture ID** (`fixtures.html?club=<id>&find=<fixtureId>`). No secret is needed, because only the two signed-in players can use it.
3. **Starting again:** a new offer after a time was agreed starts over; the agreed date and time stay until a new one is agreed. A club admin can also cancel it (Manage fixtures).
4. **Clearing a result** already clears the match date; it clears the time too, and closes the arranging.
5. **Times are club local** (no time zone stored): a date plus an hour, as the clubs are all in one zone today. "Today" on the server is worked out in `Europe/Dublin` (one constant in `schedule.ts`).

## 5a: Schema

One migration (`supabase migration new alex_find_a_time`, applied with `apply_migration`, schema `alex` only):

- `alex.clubs.opening_hours jsonb null`: `{"0": {"open": true, "from": 12, "to": 22}, … "6": …}` (0 = Sunday, `to` is the closing hour, last start `to - 1`, `to` up to 24). Null means the feature is off. A check that it's an object.
- `alex.fixtures.match_time time null`, check whole hours only (`extract(minute from match_time) = 0`).
- `alex.fixture_schedules`:
  - `fixture_id uuid primary key references alex.fixtures on delete cascade`, `club_id text not null`
  - `status text not null default 'open'` (`open`, `agreed`, `cancelled`)
  - `turns jsonb not null default '[]'`: a list of `{ no, playerId, kind: 'offer'|'narrow', slots: [{ d: 'YYYY-MM-DD', h: 19, s: 'free'|'maybe' }], at }`
  - `agreed_date date null`, `agreed_hour smallint null`, `agreed_by uuid null`
  - `created_at`, `updated_at`; index on `(club_id, status)`.

**Files:** `supabase/migrations/<version>_alex_find_a_time.sql`.

## 5b: Server actions

New module `supabase/functions/alex-api/schedule.ts`, all POST (they need the account), in `CLUB_POST` in `index.ts`:

| Action | Who | Data | Does |
|---|---|---|---|
| `getSchedule` | the two players; approvers and club admins read only | `fixtureId` | The schedule (turns, status, agreed time), whose turn it is, the club's opening hours and the 14-day window |
| `offerTimes` | a player of the match, on their turn (or anyone of the two when there is none, or after agreed/cancelled) | `fixtureId, slots, turnNo` | Adds an `offer` turn. Slots must be in the window, not past, in open hours, no repeats, 1 to 336 |
| `narrowTimes` | the player whose turn it is | `fixtureId, keep, turnNo` | Adds a `narrow` turn: `keep` must be a subset of the last turn, at least 2 and fewer than it had |
| `agreeTime` | the player whose turn it is | `fixtureId, slot, turnNo` | `slot` must be in the last turn and still in the future; sets `fixtures.match_date`/`match_time`, status `agreed` |
| `cancelSchedule` | club admin | `fixtureId` | Status `cancelled` (the match date stays) |

- Whose turn: the player who didn't make the last turn. Shared checks in one gate: signed in, the match has both players and no result, the club has opening hours.
- `turnNo` is the number of turns the caller saw; a different number gives `409 "Mark has already answered: reload to see the latest times."` so two phones can't cross.
- `updateFixtureResult` sets the schedule to `cancelled` when a result is saved and clears `match_time` with the date when clearing.
- `getFixtures`, `getPlayerFixtures` and `listPendingResults` add `matchTime` (`'19:00'` or `''`) and `schedule: { status, turnPlayerId }` (no slots) for the badges.
- `upsertFixture` (Manage fixtures) takes an optional `matchTime`.
- `getClub` adds `openingHours`; `updateClubSettings` takes `openingHours` (null turns the feature off), each day checked (`from < to`, 0 to 24).

**Files:** `schedule.ts` (new), `index.ts`, `fixtures.ts`, `clubs.ts`. Deploy, then `node scripts/verify-api.mjs` (add: `getSchedule` without an account is refused).

## 5c: Club settings: opening hours

- `club-settings.html` / `club-settings.js`: a section "Arranging matches" with "Players can arrange match times" and, when ticked, the opening hours table from the prototype (Mon to Sun, opens / closes selects, Closed, the small bar of open hours). Saved with the rest of the settings.

**Files:** `club-settings.html`, `assets/js/pages/club-settings.js`, `assets/css/style.css`, `assets/js/utils/help-catalog.js` (`settings.findTime`, `settings.openingHours`).

## 5d: Match time wherever a date shows

- `Formatters.formatDate` callers get the time when there is one: "Thu 17 Dec, 19:00" (fixture rows, bracket boxes, result dialog header, Home, player page, Results).
- Manage fixtures: the fixture dialog gets an optional Time (hour select) next to Date.
- `result-dialog.js`: saving a result keeps the date field as today; the time isn't asked for there.

**Files:** `assets/js/utils/formatters.js`, `assets/js/utils/league.js`, `assets/js/components/bracket.js`, `assets/js/pages/manage-fixtures.js`, `assets/js/pages/home.js`, `assets/js/pages/player.js`.

## 5e: The Find a time dialog

- New component `assets/js/components/find-time.js` (+ styles in `style.css`): `FindTime.open({ club, fixture, onDone })`, opened with `AccountSession.openDialog`. Built from the prototype:
  - **Offer mode** (first offer, or Suggest other times): the paint grid (tap cycles free, maybe, clear; drag along a day; closed hours striped; the other player's latest times outlined when suggesting back), then Share.
  - **Choose mode** (your turn): the latest list only; tick one (Agree) or several (Send N to Mark); ruled-out times crossed out with the explanation; "None of these work: Suggest other times".
  - **Waiting** (their turn): the list you sent, "Waiting for Mark", Share again.
  - **Agreed:** the agreed time, Share (to tell the other player), Start again.
  - The rounds strip ("Karl offered 9 › Mark kept 4 › Karl chooses") in every mode.
  - Share: `navigator.share` when there is one, else WhatsApp and Copy link; the texts from the prototype.
- `result-dialog.js`: "Find a time" at the bottom left (the yellow ring) when the viewer is one of the two players, the match has no result and the club has opening hours. With an open schedule it reads "Your turn: pick a time" or "Arranging…".
- `fixtures.js`: `?find=<fixtureId>` opens the dialog for that match once the page has loaded; not signed in, it opens Connect first and carries on after (take `find` out of the address afterwards, like `?invite=`). Someone else opening it gets "This link is for Karl and Mark's match."
- Badges: `League.fixtureRow` and the bracket box show "Your turn to pick a time" (brass) on the viewer's own match when `schedule.turnPlayerId` is theirs; Home lists it under the player's matches.
- Manage fixtures: an open or agreed schedule shows on the fixture, with Cancel for the club admin.

**Files:** `assets/js/components/find-time.js` (new), `assets/js/components/result-dialog.js`, `assets/js/pages/fixtures.js`, `assets/js/utils/league.js`, `assets/js/components/bracket.js`, `assets/js/pages/home.js`, `assets/js/pages/manage-fixtures.js`, `assets/js/utils/account-session.js` (carry on after Connect), `components/scripts.html` (load `find-time.js`, then `node scripts/sync-components.mjs`), `assets/css/style.css`, `assets/js/utils/help-catalog.js` (`result.findTime`, `findTime.grid`, `findTime.choose`, `findTime.suggest`, `findTime.share`).

## 5f: Docs, help, cache, checks

- `docs/API.md`: the five actions, the new fields (`openingHours`, `matchTime`, `schedule`) and the rules.
- `PROJECT_MAP.md`: `schedule.ts`, `find-time.js`; `CLAUDE.md`: the module list and the `?find=` link next to `?invite=`.
- `sw.js`: add `find-time.js` to the shell list, bump the cache name.
- Delete nothing in `prototypes/`: keep `scheduler.html` as the reference.

## Verify

Two accounts linked to players in a test league (or Ierne Snooker, Karl and Mark), on two phones or two browsers:

1. Club settings: tick "Players can arrange match times", close Wednesday, save.
2. As Karl, open Karl v Mark (no result): "Find a time" is bottom left. Offer 6 hours; Wednesday is striped and can't be tapped. Share: the WhatsApp text and link look right.
3. As Mark, open the link signed out: Connect first, then the dialog in Choose mode. Tick 3, send them back. Karl's match on Fixtures shows "Your turn to pick a time".
4. As Karl, tick all 3: blocked. Tick 2, send. As Mark, tap a crossed-out time: the explanation. Tick 1, agree: Fixtures shows "Thu 17 Dec, 19:00" on the match.
5. Suggest other times from Choose mode, and Start again after agreeing: both work; the agreed time stays until a new one.
6. Answer on both phones at once: the second gets "already answered, reload".
7. A third player opening the link is refused; saving a result closes the arranging; clearing it clears the date and time.

## Size

L overall: 5a S, 5b M, 5c S, 5d S, 5e L, 5f S.
