# Ladder competitions

Status: **built** (23 Dec 2026), waiting for the Edge Function deploy and the checks under Verify. Stage A was the prototype, `prototypes/ladder.html`; stage B is built as described under "As built". This work also took in the three small items from `docs/plans/shared-patterns-2026-12-23.md` (item 0, done).

## The idea

A ladder ranks every player in one list. A player can challenge someone up to a set number of places above them. If the challenger wins, they either jump above the beaten player, with everyone in between moving down one, or the two swap places (a setting). If the challenger loses, nobody moves. Prizes go to whoever is at the top on chosen dates, such as Christmas or the end of the season, and to whoever spends the most days at the top. Deadlines keep challenges moving. Cooling-off periods stop one player being challenged again and again.

## Decided (23 Dec)

- **Starting order:** the club admin sets it with a random draw, by handicap, or by moving players up and down. Players who join later start at the bottom.
- **Challenges:** players make them in the app, and the club admin can make one for a player who doesn't use it. The other player is told with a share link (Share, WhatsApp or Copy), as Find a time does, because Alex sends no messages itself.
- **Missed deadline:** the challenge shows as overdue. The club admin awards it to either player or cancels it.
- **Season:** a ladder has a start and an end date (the competition's `starts_on` and `ends_on`) and prize dates.

## The prototype

Open `prototypes/ladder.html` straight from the folder; it needs no server. Its made-up season runs from 1 Oct to 31 Mar, and its "today" is 5 Jan. The bar at the top switches screens, picks who you are viewing as (any player, or Club admin) and moves the date on.

| Screen | Becomes in the app | Shows |
|---|---|---|
| Ladder | Standings, when the competition is a ladder | The ladder with the challenge range marked. Each row has a **Challenge** button or the reason why not (has a challenge open, protected, away, played them recently). Labels show open, overdue, protected and away, and days at the top. A summary shows the leader's run, the next prize date and the open challenges. The admin can add a late joiner. |
| Challenge and share | A new dialog from Standings | Play-by date, best of, and what happens if either player wins. Then a share sheet with the message. |
| Challenges | Fixtures, when the competition is a ladder | Open challenges in deadline order, overdue ones in red, and played ones with what moved. Enter result, Find a time and Withdraw for the two players. Award to either player and Cancel for the admin. Make a challenge for a player. |
| Result dialog | The result dialog | Score, plus a preview of the ladder under both "jumps above" and "swap places". Saving slides the rows to their new places. |
| Prizes and history | A Prizes section on Standings, and the Player page | Each prize date with its winner or "if it ended today", days at the top, the suggested extra awards, a position-over-time chart per player, and a log of what happened. |
| Settings | The competition dialog, Ladder section | Every rule below, live. The Rules page text is written from the settings. |
| Starting order | Competitions › Players, for a ladder | Random draw, by handicap, last season's order, by hand. |

## Settings (prototype defaults)

| Setting | Default | Notes |
|---|---|---|
| Challenge up to N places above | 3 | Never below. |
| Play within | 14 days | From the day the challenge is made. Then it is overdue and the admin decides it. |
| Open challenges per player | 1 | Made and received counted together. |
| Best of | 5 | As for other competitions. Handicaps apply as they do now. |
| When the challenger wins | Jumps above | Or Swap places. |
| Protected after defending | 7 days | Nobody can challenge them for this long. 0 turns it off. |
| Same two players again after | 28 days | 0 turns it off. |
| Prize dates | Christmas Day, season end | Any number, each with a name. |
| Most days at the top | on | A prize. |

The owner's phrase "how long before the same player can be challenged successively" fits two rules, so the prototype has both: **protected after defending** (nobody may challenge them) and **same two players again after** (this challenger may not). Question 3 asks whether to keep both.

## Suggested (common on ladders; in the prototype, marked SUGGESTED)

1. **Drop when idle:** a player with no match for N days drops M places. This stops someone sitting on a high place. Players who are due drop together, so two idle players don't push each other down. The clock should start when the rule is turned on, not at the start of the season.
2. **Away (holiday or injury):** up to N days a season. While away, a player keeps their place and can't challenge or be challenged. The prototype's "I'm away…" marks seven days; the real one asks for dates.
3. **No new challenges before a prize date** (N days): so the top of the ladder can't change through a challenge the leader has no time to play before the date.
4. **Withdraw:** a challenger can take back a challenge before it is played. Nobody moves.
5. **Biggest climber** and **most challenges played:** extra awards that reward taking part.
6. **Rules page written from the settings,** so the rules players read always match what the app enforces.
7. **Position chart** per player over the season, on the Player page.
8. **Not in the prototype, for later:**
   - *Pyramid ladder:* tiers of 1, 2, 3 and so on; you challenge within your tier or the one above.
   - *Must accept, with N declines a season:* the decided rule is that every challenge stands.
   - *Challenge the leader from anywhere* once a season, as a wild card.
   - *Play-offs at the end:* the top N go into a knockout. This would use the existing link from a league to a knockout stage, extended to a ladder.

## Answers from the prototype review (23 Dec)

- The ladder moves when a result is **posted**, not when it is approved. A changed or cleared result is replayed. *Changed 31 Dec 2026:* the move counts from the **match date**, not the day the result was entered, everywhere (order, chart, days at the top, prizes, protection, rematch wait). Saving a result that would change a decided prize, or leave a challenge that could not have been made, warns first (`LADDER_IMPACT`); once accepted, such challenges stand.
- Of the suggestions, only the **extra awards** are built (biggest climber, most challenges played), plus withdraw and the rules written in words. Drop when idle, away and the lock before a prize date are not built.
- Challenges go up the ladder only. The settings can be changed at any time; each challenge keeps the move rule in force when it was made.
- Layout: Standings shows the ladder list first, then the position chart (swapped, and the summary boxes above them removed, in feedback-2026-12-31 item 1), then Prizes and Days at the top (the "Prizes and history" ladder section moved to the top). Fixtures shows open challenges; Results shows the played ones. Competitions manages the settings in General and the players and starting order in Players, with **no Fixtures tab** for a ladder. The rules in words are on Standings ("How this ladder works"), not on `rules.html`.
- Not built for now: a knockout play-off at the end, the position chart on the Player page.

## As built (stage B)

**Order from a replay.** The order is never stored. `ladder.ts` (pure, checked by `scripts/check-ladder.mjs`) replays it from the starting order (`competition_players.seed`): players who joined after the first challenge go to the bottom, and each decided challenge is applied by the date it was played (one day's matches in the order posted). Days at the top, the chart, the prize winners and the awards come from the same replay. Each day at the top goes to whoever was top at the end of it.

**Schema** (migration `20261223204325_alex_ladder`): `competition_type` and `fixtures.stage` gain `'ladder'`; `competitions.ladder_rules jsonb` (range, play days, open challenges, move rule, protection days, rematch days, prize dates, awards on or off); `alex.ladder_challenges` (one row per challenge fixture: positions when made, move rule, play-by date, awarded, who made it). A challenge is a fixture (group `ko`, player A the challenger), so the result dialog, approvals, scorecard photos, breaks, handicaps and Find a time work unchanged. Prize dates live in `ladder_rules`, and there is no event log table: joins come from the roster and results from the fixtures.

**API** (`ladders.ts`; see `docs/API.md`, Ladders): `getLadder`, `makeChallenge`, `cancelChallenge` (withdraw by the challenger, or call off by a club admin), `awardChallenge` (club admin, once overdue), `setLadderOrder`. Rules are checked on the server with the same reasons the page shows, inside a transaction that locks the competition. Fixture admin actions are refused for ladders.

**Pages:** `standings.html` (`ladder-view.js`), `fixtures.html` (open challenges), `results.html` (played), `competitions.html` (General settings with prize dates, Players with the starting order), `player.html` (place on the ladder), Home links ladders to Standings. Help-catalog keys `ladder.*` and `comps.ladder*`; `sw.js` at `alex-shell-v59`.

## Items

| Item | What | Size |
|---|---|---|
| 0 | Shared-pattern gaps, from `shared-patterns-2026-12-23.md` | S, done |
| 1 | Prototype review; settle the questions | done |
| 2 | Schema and replay module, with a check script | L, done |
| 3 | API actions and server-side rule checks | L, done (to deploy) |
| 4 | Competitions: ladder type, settings, starting order, prize dates | M, done |
| 5 | Standings: chart, ladder, Challenge dialog, share; Prizes and Days at the top | L, done |
| 6 | Fixtures: open challenges, admin decisions; Results: played challenges | M, done |
| 7 | Rules text (on Standings), help catalog, docs | M, done |

### Item 0: shared-pattern gaps

These were found in the shared-patterns review (`shared-patterns-2026-12-23.md`):

1. **Precache the animated JP logo.** Add `assets/icons/jpLogo-animated.svg` to `SHELL` in `sw.js` and bump the cache name. `jp-logo.js` fetches it on load; without it in the shell, the installed app's logo doesn't animate offline. JP logo spec, step 6.
2. **Short pattern docs.** Add `docs/UI_BRIEF_MESSAGE.md` and `docs/UI_CONTEXTUAL_HELP.md`, each a few lines linking to `cursor-sites-shared/ui/BRIEF_MESSAGE.md` and `cursor-sites-shared/ui/CONTEXTUAL_HELP.md` (asked for by `CONVENTIONS.md`). Copy FamilyTree's and retarget them to Alex's catalog global and the place of its **?** buttons.
3. **Line endings.** `assets/js/components/feedback-report.js` shows as modified, but `git diff` is empty and the content matches the shared copy. It is only LF on disk against CRLF on checkout. Clear it with `git checkout -- assets/js/components/feedback-report.js`. It will come back after each `sync-ui.ps1` run, which writes LF.

**Verify:** install the app on a phone, go offline, open any page and tap the footer logo: it replays.

## Verify (stage B)

On a test club, create a ladder of 8 players. Then:
1. Set the order by handicap.
2. Challenge from 8th to 5th and post a win. The ladder moves as the setting says, and the defender is protected only after a defence.
3. Let a challenge go overdue, and award it as the admin.
4. Add a late joiner. They go to the bottom.
5. Correct an old result. Everything after it is replayed.
7. Withdraw a challenge as the challenger, and call one off as the admin: nobody moves.
6. Days at the top, the prize winners and the awards match the chart.
