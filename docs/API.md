# alex-api contract

One Supabase Edge Function on the shared Apps project (`yzyipxvlsoxfphwobfkb`), schema `alex`.

URL: `https://yzyipxvlsoxfphwobfkb.supabase.co/functions/v1/alex-api` (set only in `assets/js/config/app-config.js`).

## Request shapes

**GET** (public reads, no headers): `?action=<name>&club=<clubId>&…`

**POST**: `Content-Type: application/x-www-form-urlencoded`, one field `data` holding JSON:

```json
{ "action": "upsertPlayer", "clubId": "riley", "data": { "playerName": "Ann" }, "sessionToken": "…" }
```

Both shapes are CORS-simple, so there is no preflight. `sessionToken` comes from `register` or `connect` and is kept in `localStorage`.

**Success:** `{ "success": true, … }`. **Error:** HTTP status plus `{ "success": false, "error": "<readable>", "code": "<CODE>" }`.

| Code | Meaning |
|---|---|
| `AUTH_REQUIRED` (401) | No valid session: connect again |
| `FORBIDDEN` (403) | Signed in, but the role doesn't allow it |
| `NOT_FOUND` (404) | Row not found in this club |
| `CONFLICT` (409) | Not allowed in the current state (e.g. fixtures already exist) |
| `LADDER_IMPACT` (409) | A ladder result would change a decided prize or undo a challenge's grounds: send it again with `acceptImpact: true` to go ahead |
| `LIMIT_REACHED` (409) | The club's competition or player limit |
| `NOT_EMPTY` (409) | Deleting a competition that still has fixtures or players: remove them first |
| `CLUB_REQUIRED` / `CLUB_NOT_FOUND` / `CLUB_SUSPENDED` | Club problems; pages lock themselves |
| `RATE_LIMITED` (429) | Too many sign-in attempts |
| `BAD_REQUEST` (400) | Validation; `error` says what is wrong |

## Roles

- **Main admin** (`accounts.is_admin`): everything, every club, plus the club and account master pages. Can act in suspended clubs.
- **Club admin** (`account_clubs.role = 'admin'`): manages one club's players, competitions, fixtures, accounts and settings.
- **Approver**: may enter, change and approve any result in the club.
- **Player**: may post their own match's result (when the club allows it), add breaks, attach a scorecard photo.

## GET actions

All except `ping` and `getClub` refuse unknown or suspended clubs.

| Action | Params | Returns |
|---|---|---|
| `ping` | | `{ service }` |
| `getClub` | `club` | `club`: `{ clubId, name, shortName, venue, contact, defaultGame, heroKey, heroUrl, notes, rules, previousRules, previousRulesUntil, currency, playerResults, resultWindowHours, openingHours, status, limits: { maxCompetitions, maxPlayers, competitions, players } }` (answers for suspended clubs too). `openingHours`: `{ "0"…"6": { open, from, to } }` by weekday (0 = Sunday, whole hours, `to` up to 24), or null when Find a time is off |
| `getCompetitions` | `archived=1` to include archived | `competitions[]`: competition fields (below) plus `playerCount, fixtureCount` (every fixture row), `matchCount` (those that will be played: no byes, and the `GF-R` rematch only once the grand final is won by B) and `playedCount` |
| `getCompetitionGroups` | `compId` | `competition`, `groups[]: { groupId, name, displayOrder, playerCount }` |
| `getPlayers` | optional `comp`, `group` | Without comp: `players[]: { playerId, playerName, active, compCount, matchCount, claimed }`. With comp: the roster `{ playerId, playerName, groupId, seed, active, claimed }` |
| `getPlayerComps` | `playerId` | `competitions[]: { compId, name, isCurrent, competitionType, gameType, archived }` |
| `getFixtures` | optional `comp`, `competitionType` | `competition`, `groups[]`, `fixtures[]` (below), `handicaps` (`{ playerId: value }`, everyone's handicap today for the competition's game type when it uses handicaps, else null). In a handicapped competition each fixture also has `handicapA` and `handicapB`: each side's handicap as on the match date (today when there is no date), or null. Without `comp`: the first current competition; `competition: null` when there is none |
| `getPlayerFixtures` | `playerId` | `fixtures[]` with `compName`, across competitions that aren't archived |
| `getBreaksForFixture` | `fixtureId` | `breaks[]: { breakId, playerId, value }` |
| `getStandings` | optional `comp` (default: first current league) | `competition`, `groups[]: { groupId, name, rows[] }`; row: `{ playerId, playerName, played, won, lost, drawn, framesFor, framesAgainst, frameDiff, points, unapproved, position, tied }`, already in tiebreak order (points, frame difference, head-to-head among the tied players, applied again within any set still level). Players still level share a `position` and have `tied: true`; they are listed by name only for a stable order |
| `getTopBreaks` | optional `comp`, `group`, `withStages=1` (a league: also its knockout stages; ignored with `group`), `player` (one player's breaks), `limit` (≤200, default 25) | `breaks[]: { breakId, fixtureId, playerId, playerName, value, compId, compName, groupId, stage, roundLabel, matchDate, opponentName }`. Without `comp`: the whole club. Each break is listed only when it reaches its competition's `minTopBreak` (smaller breaks are still recorded) |
| `matchCalendar` | `fixture` | **A calendar file, not JSON** (`text/calendar`): the match as one event, from its date and time (Irish time), lasting best-of × 30 minutes + 30 for snooker or best-of × 10 + 15 for pool, at the club's name and venue. For "Add to calendar"; no sign-in. 409 when the match has no date and time |
| `getLadder` | optional `comp` (default: the first current ladder) | A ladder's state, replayed from its starting order and decided challenges (see Ladders below): `competition, rules, today, seasonStart, started, players[] { playerId, playerName, position, startPos, daysAtTop, protectedUntil, handicap }` (top first), `challenges[] { fixtureId, challengerId, defenderId, challengerName, defenderName, challengerPos, defenderPos (when made), issuedOn, playBy, status ('open'\|'overdue'\|'played'\|'awarded'), decidedOn, scoreA, scoreB, bestOf, resultApproved, moveRule, move (null, or how the ladder moved) }` (newest first), `eligibility { challengerId: { defenderId: reason or null } }` (null means the challenge is allowed; reasons `self, not-above, out-of-range, not-started, over, own-open, their-open, protected, again`), `history[] { date, order[] }` (the order at the end of each day), `topStreak { playerId, days }`, `prizes[] { name, date, past, playerId }` (the winner once past, else who is top now), `awards { mostDays[] { playerId, days }, climber[] { playerId, from, to, gain }, mostPlayed[] { playerId, played } }` (the top three of each, most first; `climber` and `mostPlayed` are empty when that award is off), `handicaps` |
| `getHandicaps` | | `handicaps[]` (history, newest first) and `latest[]` (current per player and game type): `{ handicapId, playerId, playerName, active, gameType, handicap, effectiveDate, reason, setBy }`. Handicaps are per game type |

**Competition fields:** `compId, name, competitionType ('league'|'knockout'|'double-eliminator'|'ladder'), gameType ('snooker'|'pool-8'|'pool-9'|'pool-10'), parentCompId, bestOf, roundBestOf (a round's best of by round key, e.g. `{ "WF": 5 }`; see `setRoundBestOf`), pointsPerWin, pointsPerFrame, useHandicaps, showSitOuts, minTopBreak (0–147; 0 lists every break on Top Breaks), entryFee (an amount such as 10 or 7.5, or null for none), paymentMethods (names Entry fees offers besides Cash and Other, at most 10 of 30 characters), startsOn, endsOn, isCurrent, archived, displayOrder, notes`, and for a ladder `ladderRules` (below).

**Fixture fields:** `fixtureId, compId, groupId, stage ('group'|'knockout'|'ladder'), roundLabel, roundName, playerAId, playerBId, slotA, slotB, playerAName, playerBName, isBye, matchDate, matchTime ('HH:MM' or empty), schedule (null, or `{ status: 'open'|'agreed', turnPlayerId }` while Find a time is in use), scoreA, scoreB, bestOf, sortOrder, resultEnteredBy, resultPostedAt, resultApproved, resultApprovedBy, resultApprovedAt, hasSlip, breakCount, ladder` (null, or for a ladder challenge `{ playBy, challengerPos, defenderPos, awarded }`; player A is the challenger). A side with no player yet has an empty id and a name such as "Winner of QF1", "Loser of W2-1" or "Bye".

## POST actions

### Accounts (no club needed)

| Action | Who | Data |
|---|---|---|
| `previewInvite` | anyone | `inviteCode` → `invite: { clubId, clubName, playerId, playerName, role, makeAdmin }` |
| `register` | anyone with an invite | `inviteCode, handle, password` → `sessionToken, account` |
| `connect` | anyone | `handle, password` → `sessionToken, account` |
| `whoAmI` | signed in | → `account` (and slides the 90-day session) |
| `signOut` | signed in | |
| `redeemInvite` | signed in | `inviteCode`: join another club, gain a role, or become main admin |
| `changePassword` | signed in | `currentPassword, newPassword`; ends the account's other sessions (this one stays connected) |
| `resetPassword` | anyone with a reset code | `handle, resetCode, newPassword` (revokes all sessions) |

`account`: `{ id, handle, isAdmin, clubs[]: { clubId, clubName, clubStatus, playerId, playerName, role } }`.

Nicknames are 3–20 lowercase letters or digits. Passwords are 8–72 characters. Invite codes last 30 days and reset codes 24 hours.

### Invites and members

| Action | Who | Data |
|---|---|---|
| `issueInvite` | club admin (main admin for `makeAdmin`) | `purpose: 'invite'`, `role: 'player'|'approver'|'admin'`, `playerId` (required for players, optional otherwise), `label`; or `makeAdmin: true` (no club); or `purpose: 'reset', accountId` → `code, expiresAt`. One live invite per player. A club admin can't reset an admin's password |
| `revokeInvite` | club admin / main admin | `inviteId` |
| `listClubAccounts` | club admin | → `players[]` (with linked `account`), `members[]`, `invites[]` |
| `setClubRole` | club admin | `accountId, role` (can't drop your own admin role) |
| `setMemberPlayer` | club admin | `accountId, playerId` (empty unlinks; a player-only account must keep a player). Links any member, yourself included; open invites for that player stop working |
| `unlinkAccount` | club admin | `accountId` (can't remove yourself) |
| `linkAccount` | main admin | `handle` or `accountId`, `clubId`, optional `playerId`, `role` |
| `listAccounts` | main admin | → `accounts[]` with clubs, `adminInvites[]` |
| `setAccountAdmin` | main admin | `accountId, isAdmin` |
| `setAccountDisabled` | main admin | `accountId, disabled` (revokes sessions) |

### Clubs

| Action | Who | Data |
|---|---|---|
| `listClubs` | main admin | → `clubs[]` (club fields plus `members, admins, createdAt`) |
| `upsertClub` | main admin | `clubId, isNew, name, shortName, venue, contact, defaultGame, maxCompetitions, maxPlayers, heroKey, status ('active'|'suspended')` |
| `deleteClub` | main admin | `clubId, confirm` (= the club ID). Deletes everything, including photos |
| `uploadClubHero` | main admin | `clubId, base64, mimeType` (≤1 MB) → `heroUrl`. An upload wins over `heroKey` |
| `removeClubHero` | main admin | `clubId` |
| `updateClubSettings` | club admin | `shortName, venue, contact, defaultGame, notes, rules, playerResults, resultWindowHours (0–720), currency (symbol, up to 3 characters, default €)`; `keepPreviousRules: true` copies the old rules and today's date to the previous rules when the rules change; `removePreviousRules: true` clears them; `openingHours` (as in `getClub`, or null to turn Find a time off) |

### Players, competitions, groups

| Action | Who | Data |
|---|---|---|
| `upsertPlayer` | club admin | `playerId?, playerName, active`. Limit checked on create and reactivate |
| `deletePlayer` | club admin | `playerId` (refused if they have fixtures, breaks or an account) |
| `bulkAddPlayers` | club admin | `names` (array or newline text) → `added[], skipped[]` |
| `upsertCompetition` | club admin | `compId?, name, competitionType, gameType, parentCompId, bestOf (odd 1–25), pointsPerWin, pointsPerFrame (a league needs at least one above 0), useHandicaps, showSitOuts (default true), minTopBreak, entryFee (`""` for none), paymentMethods (comma-separated text or a list; trimmed, Cash, Other and repeats dropped), startsOn, endsOn, isCurrent, displayOrder, notes`; leaving out `minTopBreak`, `entryFee`, `paymentMethods` or `displayOrder` keeps what the competition has; on create a league gets group `A` (`groupName`), a bracket gets group `ko`. Limit checked on create. `parentCompId` makes a knockout or double elimination a stage of a league (not archived, same club); empty unlinks, leaving it out keeps the current link, and a league can't have one. A league with stages can't change format |
| `setCompetitionArchived` | club admin | `compId, archived`. Archiving frees a slot; bringing back checks the limit |
| `deleteCompetition` | club admin | `compId`. Refused (`NOT_EMPTY`) while it has fixtures or players |
| `moveCompetition` | club admin | `compId, direction ('up' or 'down')`: swaps it with its neighbour among the club's current (or not current) competitions that aren't archived, then numbers that block's `displayOrder` 1, 2, 3… |
| `upsertCompetitionGroup` | club admin | `compId, groupId?, newGroupId, name, displayOrder` (leagues only) |
| `setLadderOrder` | club admin | `compId, playerIds[]`: who is on the ladder, top first. Before the first challenge this is the starting order. Afterwards players already on keep their place (the order given for them is ignored) and new ones join at the bottom. Refused for a player who has challenges |
| `deleteCompetitionGroup` | club admin | `compId, groupId` (must be empty) |
| `setCompetitionPlayer` | club admin | `compId, playerId, groupId` (empty or `remove: true` takes them out), `seed` |
| `setGroupRoster` | club admin | `compId, groupId, playerIds[]`: the group's whole roster |

### Fixtures and results

| Action | Who | Data |
|---|---|---|
| `generateFixtures` | club admin | `compId, regenerate, doubleRoundRobin` → `created`. Refused when results exist |
| `deleteAllFixtures` | club admin | `compId` (refused when results exist) |
| `upsertFixture` | club admin | `fixtureId?, compId, groupId, roundLabel, roundName, playerAId or slotA, playerBId or slotB ('bye' allowed on B), matchDate, matchTime (whole hour 'HH:00'; left out or blank clears it), bestOf, sortOrder`. Players and bestOf can't change once there's a result. In a bracket, a `wo:`/`lo:` side whose feeding match is already played is filled straight away. A bracket match saved as a player v `bye` puts that player straight into the unplayed matches waiting on its winner (`wo:<roundLabel>`), as generated draws do; it is refused (409) when a match waits on its loser (`lo:<roundLabel>`) |
| `deleteFixture` | club admin | `fixtureId`. Refused once the match has a result, and (except for a bye) while another fixture's `slot_a` / `slot_b` waits on it (`wo:<code>` or `lo:<code>`). Deleting a draw's bye puts the next-round place it filled back to `wo:<code>` |
| `setRoundBestOf` | club admin | `compId, roundKey, bestOf` (`''` clears it). A round's best of, kept in the competition's `roundBestOf` (keys as `League.roundOf` makes them: `L16`, `QF`, `SF` (a knockout's, or a double elimination's winners side), `LR2`, `WF`, `LF`, `GF` (the rematch follows it), `F`, league weeks `w3`; playoffs have none). Generated, pasted and hand-added fixtures default to it. The round's unplayed fixtures whose best of was the round's previous value take the new one, so one set on its own keeps it. Returns `{ roundBestOf, changed }` |
| `swapFixturePlayer` | club admin | `compId, fixtureId, side ('a'\|'b'), playerId, withFixtureId?`. Puts `playerId` on that side, or swaps. Draw: a player's direct placements outside playoffs (first-round match, plus a bye's next-round place) move together; if `playerId` is placed in the draw the two swap everywhere, otherwise `playerId` takes the side's player's places. League: with `withFixtureId` the two swap between the matches; without, `playerId` takes the side in this match only (409 if they already have a match that week and group). `playerId` must be in the competition. Refused for a bye side, a side fed from a result (`wo:`/`lo:`), a match with a result (409), or a player against themselves (409). Stops open Find a time schedules on changed matches. Returns `{ changed }` |
| `swapFixturePlace` | club admin | `compId, fixtureId, side, withFixtureId, withSide`. Draws only: swaps two places fed from other matches (`wo:` / `lo:` slots) in the same round (`roundKey`), each moving with its slot and any player already in it. Refused for a side that isn't fed from a match, different rounds, a playoff, or a match with a result (409). Stops open Find a time schedules on both matches. Returns `{ changed }` |
| `bulkAddFixtures` | club admin | `compId, rows[]: { groupId, roundLabel, playerA, playerB ('bye' allowed in a bracket; in a league a bye row is skipped), matchDate, bestOf }` by player name; all or nothing |
| `updateFixtureResult` | player in the match, approver, club admin | `fixtureId, scoreA, scoreB` (both blank clears the result, its date and time, breaks and scorecard photo), optional `matchDate` → `resultApproved`. On a ladder: `acceptImpact` (see Ladders), and `matchDate` can't be in the future. Saving or clearing a result stops an open Find a time |
| `checkFixtureResultChange` | as above | same data; dry run of the permission and bracket checks |
| `approveFixtureResult` | approver | `fixtureId` |
| `listPendingResults` | approver | → `fixtures[]` with `compName` |
| `getResultSlip` | the two players, approver | `fixtureId` → `hasImage, imageUrl` (signed, 1 hour) |
| `uploadResultSlip` / `commitResultSlip` / `discardResultSlip` / `removeResultSlip` | result editors | `fixtureId` (+ `base64, mimeType` to upload). Upload stages `pending.jpg`; commit keeps it |
| `upsertBreak` | result editors | `fixtureId, playerId, value (1–155), breakId?` (snooker only) |
| `deleteBreak` | result editors | `breakId` |
| `upsertHandicap` | club admin | `handicapId?, playerId, gameType, handicap (−200–200), effectiveDate, reason?` (up to 300 characters); `setBy` is recorded from the account. One per player, game type and date |
| `deleteHandicap` | club admin | `handicapId` |

### Ladders (`ladders.ts`, engine `ladder.ts`)

A ladder is one list of players (group `ko`, named Ladder). Its order is never stored: it is replayed from the starting order (`seed`), with late joiners added at the bottom and each decided challenge applied in the order the matches were played (a result moves the ladder when posted, before approval, but counts from its `matchDate`; matches of one day go in the order posted; a walkover, or a result with no date, counts on the day it was posted; a match dated before the season started or before a player joined counts on that later day). The chart, days at the top, prizes, protection and rematch waits all use that date. A result, date change or clearing that rewrites the past is refused with 409 `LADDER_IMPACT` until sent again with `acceptImpact: true`: it would give a prize already decided to someone else (a past prize date, or the season's awards once it is over), or a challenge made since could not have been made. `error` holds one line per change. Each challenge keeps the move rule in force when it was made. Fixtures, Generate and Paste are refused for ladders (`upsertFixture`, `swapFixturePlayer`, `generateFixtures`, `bulkAddFixtures`, `deleteAllFixtures`); results use `updateFixtureResult` as usual, and a ladder match needs a winner.

**`ladderRules`** (on `upsertCompetition`; anything left out keeps its value, defaults in brackets): `range` (3, 1–20: places above you can challenge), `playDays` (14, 1–90), `maxOpen` (1, 1–5: made and received together), `move` ('leapfrog': the winner takes the loser's place and those between move down; or 'swap'), `protectDays` (7, 0–90: after a defence, not challengeable through decided date + days − 1), `againDays` (28, 0–365: the same two again from the last decided date + days), `prizes[] { name, date }` (at most 12: top of the ladder at the end of the date), `mostDays` (true), `climber` (false), `mostPlayed` (false). Days at the top: each day goes to whoever was top at the end of it.

| Action | Who | Data |
|---|---|---|
| `makeChallenge` | a player on the ladder, or a club admin for anyone (`challengerId`) | `compId, defenderId, challengerId?` → `fixtureId, playBy, challengerPos, defenderPos, challengerName, defenderName`. Checked against the eligibility rules (409 with the reason). Makes the fixture with `playBy` = today + `playDays` |
| `cancelChallenge` | the challenger, or a club admin | `fixtureId`. Unplayed challenges only; nobody moves |
| `awardChallenge` | club admin | `fixtureId, winnerId`. Only once overdue (past `playBy`): a walkover, approved, posted now, and the ladder moves as if they had won. Stops an open Find a time |

### Find a time (`schedule.ts`)

The two players of an unplayed match arrange its time in turns. Needs the club's `openingHours` (otherwise 409 `FIND_TIME_OFF`) and a signed-in account. Slots are `{ d: 'YYYY-MM-DD', h: 0–23, s: 'free'|'maybe' }` (keys may also be sent as `"d|h"`), within the next 14 days (club time, Europe/Dublin), in open hours and not past. Every write sends `turnNo` = the number of turns the caller saw; if the other player has moved since, it is refused with 409 `STALE_TURN`, and out of turn with 409 `NOT_YOUR_TURN`. `offerTimes`, `narrowTimes` and `agreeTime` take `replace: true` to change the caller's own last turn while the other player hasn't answered it (send `turnNo` as the full count, including that turn): it is taken back and the new answer goes in its place. Others get 403 `NOT_YOUR_MATCH`.

| Action | Who | Data |
|---|---|---|
| `getSchedule` | the two players, approver, club admin | `fixtureId` → `fixture { fixtureId, playerAId, playerBId, playerAName, playerBName, compName, compType, roundLabel, roundName, matchDate, matchTime, hasResult }, me, calendar { title, location, details, date, time, minutes } or null (same text as `matchCalendar`, for the Google Calendar link), openingHours, window { today, hourNow, days }, schedule { status, turns[] { no, playerId, kind ('offer'|'narrow'), slots[], at }, agreedDate, agreedHour, agreedBy } or null, turnPlayerId` |
| `offerTimes` | either player (the one whose turn it is, once started) | `fixtureId, slots[], turnNo`. Starts afresh when there is no open schedule; otherwise suggests other times instead of choosing. Slots that have passed (a turn changed with `replace` later on) are left out quietly; if none are left, 400 "All of those times have passed" |
| `narrowTimes` | the player whose turn it is | `fixtureId, keep[], turnNo`: at least 2 and fewer than the last turn's times, all from it |
| `agreeTime` | the player whose turn it is | `fixtureId, slot, turnNo`: one of the last turn's times. Sets the fixture's `matchDate` and `matchTime` |
| `cancelSchedule` | club admin | `fixtureId`: drops the times offered; the fixture keeps its date and time |

### Entry fees (club admin)

| Action | Who | `data` |
|---|---|---|
| `listEntryFees` | club admin | `compId`. Returns `competition: { compId, name, entryFee, paymentMethods }`, `currency`, `fees[]: { playerId, playerName, active, entrant, groupId, paid, amount, paidOn, method, paidByPlayerId, paidByPlayerName, paidByName, note, recordedBy, updatedAt }` (every entrant, plus anyone who left the competition with a row still recorded) and `totals: { entrants, paid, collected, expected, outstanding }` (`expected` and `outstanding` are null with no fee) |
| `saveEntryFee` | club admin | `compId, playerId, paid, amount, paidOn, method (`cash`, `other`, one of the competition's `paymentMethods`, or the method the entry already has, e.g. an earlier `bank_transfer`, `card` or `online`), paidByPlayerId or paidByName, note`. Paid with no amount or date takes the competition's fee and today. Not paid clears the payment and keeps the note; with no note the row is removed. Returns `fee` |

**Result rules:**

- Scores are 0–99, both or neither, and at most `bestOf` frames in total. A knockout match needs a winner.
- An approver's or club admin's save is approved at once. Saving a pending player result approves it and records who approved it.
- A player's save waits for approval. The two players can keep editing until `resultWindowHours` after the first post (0 = no edits after posting).
- Clearing a result also removes its breaks and scorecard photo. When a knockout result is cleared or its winner changes, the players taken out of the matches it fed lose any breaks recorded on those matches.

### Feedback reports (club optional)

Bugs and ideas sent from inside the app (plan: `docs/plans/feedback-reports.md`). The envelope's `clubId` is recorded when there is one; an unknown club is kept as `context.requestedClubId`. Images go to the private bucket `alex-feedback` as `<reportId>/<n>.jpg`.

| Action | Who | Data |
|---|---|---|
| `submitFeedback` | main admin (for now) | `kind ('bug'|'idea'), description` (≤5,000), `page, url, appVersion, context` (object, ≤30 KB as JSON), `pageText` (≤60 KB), `images[]: { base64, mimeType }` (≤3, ≤1 MB each) → `id`. Secret URL parameters (`invite`, `code`, `token`, `reset`, `password`) are removed. 30 reports an hour per account (`RATE_LIMITED`) |
| `listFeedback` | signed in: your own reports; main admin: all (`mine` for own only) | `status` (`new`, `planned`, `done`, `declined`, `duplicate` or `all`), `before` (ISO time, for the next page), `limit` (≤100, default 50) → `reports[]` (below, without `context` and `pageText`), `counts` per status, `nextBefore`, `canReport`, `canReview` |
| `getFeedback` | the reporter, main admin | `id` → `report` (below, with `context`, `pageText` and `images[]: { url }`, signed for 1 hour) |
| `setFeedbackStatus` | main admin | `id, status`, and optionally `reviewNote` (≤2,000, for the reporter), `planRef` (≤300), `duplicateOf` (required for `duplicate`). Leaving a key out keeps its value |
| `editFeedback` | main admin; the reporter while the report is `new` (otherwise 409) | `id`, and optionally `kind ('bug'|'idea')`, `description` (≤5,000, not empty), `images[]: { index, base64, mimeType }` (replaces the stored picture at that 0-based position with a marked copy, ≤1 MB), `addImages[]: { base64, mimeType }` (adds pictures after the stored ones, 3 in all). Leaving a key out keeps its value → `report` as `getFeedback` returns it |
| `deleteFeedback` | main admin; the reporter while the report is `new` | `id`. Deletes the images too |

**Report:** `{ id, clubId, clubName, reporterHandle, reporterRole ('main-admin'|'club-admin'|'approver'|'player'), kind, description, page, url, appVersion, imageCount, status, reviewNote, planRef, duplicateOf, reviewedAt, createdAt, updatedAt }`.

## Round codes

| Format | Codes |
|---|---|
| League | week numbers `1`, `2`, … (a group with an odd number of players has one player sitting out each week; no bye fixture is made, and `upsertFixture` refuses a bye in a league) |
| Knockout | `L64-n`, `L32-n`, `L16-n`, `QF1`–`QF4`, `SF1`–`SF2`, `F` |
| Double-eliminator | winners side named like a knockout by its number of matches: `L64-n`, `L32-n`, `L16-n`, `QF1`–`QF4`, `SF1`–`SF2`, then `WF`; losers side `L{r}-{m}` (r below 16), `LF`; `GF`, `GF-R` (shown only when the losers'-side finalist wins `GF`). Draws made before 19 Dec 2026 used `W{r}-{m}` on the winners side; the pages still read it |
| Custom playoff (any bracket) | `CP-n` plus an optional round name |
| Ladder | none: challenges have stage `ladder`, an empty round label, and are titled Challenge |

**Byes:** players are shuffled (seeds first, by seed), padded to the next power of two, and byes go on the highest seed slots using standard bracket seed order. A bye fixture is the player against `slotB = 'bye'`, is left unscored, and the player goes straight into the next round. Byes are only in the first round (winners side, for a double elimination); on the losers side a player without an opponent goes straight through with no bye fixture.

**Losers side of a double elimination:** players dropping from the winners side are crossed over to a different part of the draw from the losers-side players they meet, and every losers-side pairing is chosen to make a rematch of a winners-side match as unlikely as possible (any field size, any byes). Some rematches can't be avoided, mostly in the losers final. Check with `node scripts/check-double-elim.mjs`.

**Feeds:** a side's `slot` names the match that feeds it (`wo:QF1`, `lo:L16-2`). The slot stays after the player is filled in.
