# Features from ierne-snooker and CrossGuns, and a standings review

Status: planned 10 Dec 2026. Phase A built 10 Dec 2026 (migration `alex_league_needs_points`). Phase B built 10 Dec 2026. Phase C built 10 Dec 2026. Phase D built 10 Dec 2026. Phase E built 10 Dec 2026 (migration `alex_previous_rules_min_break`). Phase F built 10 Dec 2026 (migration `alex_entry_fees_comp_min_break`), with item 12's minimum break moved to each competition. Every item of this plan is built except item 16. Keep this plan in step with the code as items are built.

This plan comes from a review of `../ierne-snooker` and `../PubliiCrossguns` for features that Alex lacks (10 Dec 2026). The owner chose which ones to build. Item numbers are the review's, so some are missing:

- **Not in this plan:** 1 (league leaders and the draw on Home) and 11 (handicaps in the bulk player import).
- **Left out on purpose:** CrossGuns' adjusted-break tiebreak and break display, the shared Admin Mode PIN, the seasons model, the Sheets migration, redirect stubs and Publii leftovers.

The owner also asked for a review of league standings: no name tiebreak, and plainer scoring text. That work is item S.

## Summary

| Item | What | Size | Phase |
|---|---|---|---|
| [S](#item-s-league-standings) | Standings: no name tiebreak (tied players share a place), plainer scoring text, refuse a league with no points | S–M | A |
| [5](#item-5-entered-by-and-approved-by-in-the-result-dialog) | "Entered by / Approved by" in the result dialog | S | B |
| [6](#item-6-results-filters) | Results filters: group, my matches | S | B |
| [7](#item-7-top-breaks-by-group) | Top Breaks by group | S | B |
| [14](#item-14-site-basics) | `404.html` and `robots.txt` | S | B |
| [3](#item-3-the-chosen-competition-follows-you) | The chosen competition follows you between pages | S–M | C |
| [2](#item-2-a-knockout-linked-to-a-league) | A knockout linked to a league | M–L | C |
| [4](#item-4-handicap-as-on-the-match-date) | Handicap as it stood on the match date | M | D |
| [9](#item-9-warning-when-a-draws-fixtures-dont-add-up) | Warning when a draw's fixtures don't add up | S | D |
| [13](#item-13-the-draw-round-by-round-on-phones) | The draw one round at a time on phones | M | D |
| [8](#item-8-player-page) | Player page | M–L | E |
| [10](#item-10-rules-in-sections-and-previous-rules) | Rules in sections, and previous rules | M | E |
| [12](#item-12-minimum-break-for-top-breaks) | Minimum break for Top Breaks | S | E |
| [15](#item-15-entry-fees) | Entry fees | L | F |
| [16](#item-16-reporters-edit-their-own-new-reports) | Reporters edit their own new reports (shared pattern) | S here | when shared lands |

Phases are in build order: each is worth shipping on its own, and later phases rely on earlier ones (2 uses 3; 8 uses 4).

**For every item:**
- A new control gets a `data-help` key and an entry in `assets/js/utils/help-catalog.js`; a new page also gets a `body[data-page]` entry.
- A change to shell assets means updating the list in `sw.js` and bumping `alex-shell-vN`.
- A change under `supabase/functions/alex-api/` means redeploying the function and running `node scripts/verify-api.mjs`.
- A schema change goes through `apply_migration` on schema `alex` only.
- New or changed actions go in `docs/API.md`, and new pages in `PROJECT_MAP.md`.

## Questions for the owner

The owner accepted every default (10 Dec 2026).

1. **Item S:** how should a shared place show? Default: `3=` on every tied row, and the tied players listed by name (only to set the order on screen; it doesn't rank them).
2. **Item 2:** should a linked knockout be able to take its players from the league table (for example the top 2 of each group)? Default: not in this round. The club admin ticks the players, as for any knockout. Taking them from the table is a possible follow-up.
3. **Item 8:** can everyone who has the club link see the player page, as with the other club pages? Default: yes.
4. **Item 12:** should the minimum break be set per club or per competition? Default: per club. **Answer (10 Dec 2026): per competition.** Built per club in Phase E, then moved in Phase F.
5. **Item 15:** who can see entry fees? Default: club admins and the main admin only. Which currency? Default: a per-club currency symbol, € unless changed.

---

## Phase A

### Item S: League standings

**How it works today:**
- `supabase/functions/alex-api/stats.ts` `applyHeadToHead` sorts by points and then frame difference. Players tied on both are re-sorted by a mini-league of their matches against each other (points, then frame difference), then **by name** (stats.ts lines 31 and 55).
- The page numbers rows 1, 2, 3, … (`standings.js` line 27), so the order that `localeCompare` sets on names becomes a ranking.
- Points come from the views `alex.league_standings_v` / `head_to_head_v` (`wins × points_per_win + frames won × points_per_frame`). That part is fine and stays.

**Problems found:**
1. Name is used as a tiebreak. The owner wants players who are still level to stay tied.
2. The mini-league is run once over the whole tied set. If it separates one player from three, the other two are not compared again on their own matches with each other, and they fall to name.
3. The text above the table always shows both scoring parts ("0 points a win and 1 a frame won").
4. A league can be saved with 0 points for a win and 0 per frame, so every player has 0 points and the table is ordered only by frame difference. The check `competitions_points_check` allows it.
5. "Then name" is also written in `standings.js` (header comment and the key under the table), in the help entry `standings.key` and in `CLAUDE.md` (the tiebreak decision).

**Change:**
1. **Server (`stats.ts`):** replace `applyHeadToHead` with a ranking that returns `position` and `tied` on each row.
   - Sort by points, then frame difference.
   - Within each set level on both, run the head-to-head mini-league among just those players: points, then frame difference.
   - If that splits the set into smaller tied sets, run the head-to-head again on each smaller set, using only the matches among its own players. Stop when a pass separates nobody.
   - Players still level share a `position` (the place of the first of them) and get `tied: true`. They are listed by name only so the order on screen stays the same each time; the header comment says plainly that name is not a tiebreak.
   - Update the header comment of `stats.ts`.
2. **API (`docs/API.md`):** add `position, tied` to the `getStandings` row and say that tied rows share a position.
3. **Page (`standings.js`):**
   - The position column shows `r.position` with `=` when `r.tied`, for example `3=`.
   - The key becomes: "Players level on points are split by [frame] difference, then by the results between the tied players. Players still level share a place."
   - Update the header comment and the help entry `standings.key` to match.
4. **Scoring text (`League.scoringText` in `assets/js/utils/league.js`):** leave out any part that is 0, and say "per".
   - Win only: "2 points per win".
   - Frame only: "1 point per frame won" ("rack" in pool).
   - Both: "2 points per win and 1 per frame won".
   - The same function feeds the Standings heading and the Competitions list, so both change. The example from the owner becomes "Snooker · Best of 3 frames · 1 point per frame won".
   - Fix the function's own comment too.
5. **No-points league:**
   - `upsertCompetition` (`competitions.ts`) refuses a league where both values are 0 (`BAD_REQUEST`: "A league needs points for a win or for each frame won").
   - The Competitions edit dialog checks the same thing before sending.
   - First check the existing data with `execute_sql` for a league with both values at 0. If there is one, ask the owner before adding a DB check constraint; otherwise add the constraint in a migration.
6. **Docs:**
   - `CLAUDE.md` decision line: "Tiebreak: points, frame difference, head-to-head among the tied players (applied again within any set still tied). Players still level share a place."
   - Remove "then name" from the hint in `competitions.js` line 135 if it is ever added there. Today it isn't, so check only.

**Files:** `supabase/functions/alex-api/stats.ts`, `competitions.ts`, possibly a migration, `assets/js/pages/standings.js`, `assets/js/utils/league.js`, `assets/js/pages/competitions.js`, `assets/js/utils/help-catalog.js`, `assets/css/style.css` (if `3=` needs width), `docs/API.md`, `CLAUDE.md`, `sw.js`.

**Verify:** use a throwaway league with four players.
- Two players level on everything, who haven't played each other, both show `2=`.
- Three players level, where the head-to-head separates one: the other two are compared on their own match.
- The scoring text for 0/1, 2/0 and 2/1.
- Saving 0/0 is refused.

**Size:** S–M.

---

## Phase B: small wins on existing pages

### Item 5: "Entered by" and "Approved by" in the result dialog

ierne shows who posted a result and when, and who approved it and when. `getFixtures` already returns `resultEnteredBy`, `resultPostedAt`, `resultApproved`, `resultApprovedBy` and `resultApprovedAt`; today only Approvals uses them.

**Change:** `assets/js/components/result-dialog.js` adds a small muted line under the score when the fixture has a result:
- "Entered by ann, 7 Dec 2026 20:14"
- then either "Approved by bob, 7 Dec 2026 21:02" or "Awaiting approval".

Dates use `Formatters.formatDateTime`.

**Files:** `result-dialog.js`, `style.css`, `help-catalog.js` (`result.audit`). **Size:** S.

### Item 6: Results filters

Both apps filter Results by group. Alex's Fixtures page already has filters for group and "My matches".

**Change:**
- `results.html` gets a group select, shown only when the league has more than one group, and a "My matches" tick box, shown only when signed in with a linked player.
- `results.js` filters the same way `fixtures.js` does.
- Move the shared filter code into `League` (for example `League.matchFilter(f, { group, mine })`) so both pages use one copy.

**Files:** `results.html`, `assets/js/pages/results.js`, `assets/js/pages/fixtures.js`, `assets/js/utils/league.js`, `help-catalog.js`. **Size:** S.

### Item 7: Top Breaks by group

`getTopBreaks` already accepts `group`.

**Change:** `top-breaks.html` / `top-breaks.js` show a group select when the chosen competition is a league with more than one group (from `getCompetitionGroups`). It is hidden for "Whole club" and for brackets.

**Files:** `top-breaks.html`, `assets/js/pages/top-breaks.js`, `help-catalog.js`. **Size:** S.

### Item 14: Site basics

- **No indexing:** built as `<meta name="robots" content="noindex">` in `components/head.html`, not a `robots.txt`. GitHub Pages serves Alex under `/Alex/`, and crawlers read `robots.txt` only at the domain root, so the file would have done nothing.
- **`404.html`:**
  - Use the site's components (head, header, footer) and the hat-tip still.
  - Text: "That page isn't here."
  - Links: back to the club's Home (the last club from `AppConfig.lastClub()` when known) and to the landing page.
  - Use relative paths that work under `/Alex/` on GitHub Pages: test the 404 from a nested address.
  - Add it to `scripts/sync-components.mjs` targets if that script lists pages; otherwise it is picked up automatically.

**Files:** `components/head.html` (then sync), `404.html`, `assets/js/pages/not-found.js`, `assets/js/main.js`, `PROJECT_MAP.md`. **Size:** S.

---

## Phase C: competition flow

### Item 3: The chosen competition follows you

Today each page picks the `?comp=` competition, or else the first current one (`League.fillCompSelect`). Links in the menu don't carry `?comp=`, so moving from Standings to Results goes back to the default.

**Change:**
1. **Remember the choice:** `League.fillCompSelect` and `League.setCompInQuery` save the chosen compId per club in `localStorage` (`alex.comp.<clubId>`).
2. **Use it as a fallback:** after `?comp=`, use the remembered competition when it is in this page's list. Otherwise use the first current one, as now. Standings lists only leagues, so a remembered knockout is skipped there. That doesn't clear the memory.
3. **Menu links:** built without changing `preserve-club-param.js`. The pages read the remembered competition themselves, so menu links need no `comp=` (links rewritten when the page loads would go stale once the picker changes). Shared links still carry `?comp=`, because each page keeps it in the address bar.
4. **Old competitions:** an archived or deleted competition in memory is simply not found and is ignored.

**Files:** `assets/js/utils/league.js`, `assets/js/utils/preserve-club-param.js`, `CLAUDE.md` (Architecture: `?comp=` is remembered per club). **Size:** S–M.

### Item 2: A knockout linked to a league

The schema already has `competitions.parent_competition_id` (set to null when the parent is deleted), and `upsertCompetition` / `getCompetitions` carry `parentCompId`. No page uses it.

**Change:**
1. **Competitions, a league's manage view:** a "Knockout stage" section.
   - It lists the knockout(s) linked to this league, each opening its own manage view.
   - "Add knockout stage" opens the usual new-competition dialog, filled in:
     - name: "<league> Knockout"
     - format: knockout (double elimination can be chosen)
     - the league's game, best of and handicap setting
     - `parentCompId` set
   - The competition limit applies as usual; the dialog's "x of y" shows it.
2. **Edit dialog:** for a knockout or double elimination, a "Stage of league" select (none, or a league that isn't archived) so an existing knockout can be linked or unlinked.
3. **Competitions list:** a linked knockout shows "Knockout of <league>" in its meta line.
4. **Standings / Fixtures / Results:** a league's summary line adds "Knockout: <name>", linked to the draw. A linked knockout's summary adds "League: <name>".
5. **Fixtures opens the knockout once the league is finished.** If the page opened with no `?comp=` and the default competition is a league whose matches are all played, open the linked knockout instead (when it has fixtures). Ignore item 3's remembered competition for this check only when it is that league. An explicit `?comp=` is always respected.
6. **Top Breaks:** for a league with a linked knockout, an "Include the knockout" tick box, on by default.
   - Server: `getTopBreaks` takes `withStages=1`. It then includes fixtures of competitions whose `parent_competition_id` is the chosen one.
   - The group filter (item 7) applies only to league matches, so it greys out the tick box.
7. **Home cards:** a linked knockout shows under its league's card as a second line ("Knockout: …, 3 of 7 matches played"). It is not shown as a separate card.
8. **Archive and delete:**
   - Archiving a league asks "Also archive its knockout?"
   - Deleting a league leaves the knockout standing on its own. The FK sets the link to null; say so in the confirm text.

**Not included:** filling the knockout from the league table (question 2).

**Files:** `assets/js/pages/competitions.js`, `fixtures.js`, `standings.js`, `results.js`, `top-breaks.js`, `home.js`, `supabase/functions/alex-api/stats.ts` (`withStages`), `competitions.ts` (check that `parentCompId` must be a league of the same club and not archived; refuse a league as child), `help-catalog.js`, `docs/API.md`, `sw.js`. **Size:** M–L.

---

## Phase D: handicaps and draws

### Item 4: Handicap as on the match date

Today `getFixtures` returns `handicaps: { playerId: value }`, the latest on or before today (`fixtures.ts` `currentHandicaps`). Old results then show today's handicap, not the one played under.

**Change:**
1. **Server:** for a competition with `use_handicaps`, each fixture gets `handicapA` and `handicapB`: the latest handicap for that player and game type with `effective_date <= coalesce(match_date, current_date)`. Do it in one query with a lateral join, or by loading the club's history for that game type and picking in TypeScript. Keep the `handicaps` map (today's values) for the result dialog when entering a new date, and for compatibility.
2. **Fixture rows and the draw (`League.fixtureRow`, `Bracket`):** use `f.handicapA` / `f.handicapB` when present, else the map.
3. **Result dialog:** when the date field changes, recompute the shown handicaps from the history. Load it once per page with `getHandicaps`, filtered to the game type, the way ierne's `handicapOnDate` does.

**Files:** `supabase/functions/alex-api/fixtures.ts`, `assets/js/utils/league.js`, `assets/js/components/bracket.js`, `assets/js/components/result-dialog.js`, `docs/API.md`. **Size:** M.

### Item 9: Warning when a draw's fixtures don't add up

ierne warns when a player on the roster is in no first-round match, or (single knockout) is in more than one match as a named player. Alex generates draws, but club admins can edit or add matches by hand on Manage fixtures.

**Change:**
- `manage-fixtures.js`, for knockouts and double eliminations, works out the problems from the roster (`getPlayers` with `comp`) and the fixtures:
  - a roster player who is in no fixture;
  - in a knockout, a player named in more than one fixture (`wo:`/`lo:` slots don't count);
  - a fixture player who isn't on the roster.
- They show as a dismissible notice above the list: "This draw doesn't add up: …". Once dismissed it stays hidden until the list of problems changes.

**Files:** `assets/js/pages/manage-fixtures.js`, `style.css`, `help-catalog.js`. **Size:** S.

### Item 13: The draw round by round on phones

On a narrow screen, a draw with 16 or more players needs a lot of sideways scrolling, and the round names scroll away.

**Change:**
- In `Bracket`, below about 600 px wide, a sticky bar over the draw shows the current round's name with ‹ and › buttons.
- The draw snaps to one round column at a time (`scroll-snap`), and the buttons scroll a column at a time.
- The title follows when the user swipes. Use an `IntersectionObserver` on the columns.
- For a double elimination the bar shows the side too ("Losers round 2").
- Connector lines (`Bracket.drawLines`) are redrawn after a scroll only if they're positioned by scroll offset. Check before changing.
- Wide screens keep today's layout.

**Files:** `assets/js/components/bracket.js`, `assets/js/pages/fixtures.js`, `style.css`, `help-catalog.js`. **Size:** M.

---

## Phase E: players and rules

### Item 8: Player page

There is no page for one player. `getPlayerComps` and `getPlayerFixtures` exist but nothing calls them.

**Change:**
1. **Server, a new GET `getPlayerProfile`** (`playerId`), in `stats.ts`, which returns:
   - the player (name, active);
   - per competition that isn't archived: format, game, group, played/won/lost, frames for/against and, for a league, the place in the group (from item S's ranking);
   - matches (`getPlayerFixtures` rows, newest first);
   - their top breaks (best 10);
   - the current handicap per game type, with history.

   Archived competitions are summed up in one "Earlier competitions" line, or left out. Pick when building.

   **As built:** no new action. The page uses the existing reads (`getPlayers`, `getPlayerComps`, `getPlayerFixtures`, `getCompetitions`, `getHandicaps`, `getStandings` per league) and a new `player` filter on `getTopBreaks`. Archived competitions are left out. The header shows a "You" badge for your own player and "Retired" for one who isn't active. Matches are split into Still to play and Played, and tapping a row opens the result dialog as on Fixtures. The handicap history shows only when there has been a change.
2. **Page `player.html?club=&player=`** (`assets/js/pages/player.js`, added to `main.js` `PAGES`):
   - Header: name and "Plays as you" when it's your own player.
   - Sections: competitions, recent matches (tap to open the result, read-only unless you may edit it), breaks (snooker only), handicaps.
3. **Links to it:**
   - player names in Standings, Top Breaks and Handicaps;
   - Players (club admin) gets a "View" link;
   - the account menu gets "My page" when the account plays in this club.

   Fixture rows and the draw keep their tap-to-enter-result behaviour, so names there stay as they are.
4. **Not a menu item.** It's reached from names.

**Files:** `supabase/functions/alex-api/stats.ts`, `index.ts`, `player.html` (new; components synced), `assets/js/pages/player.js` (new), `assets/js/main.js`, `standings.js`, `top-breaks.js`, `handicaps.js`, `players.js`, `assets/js/utils/account-session.js`, `style.css`, `help-catalog.js` (+ `player` page entry), `docs/API.md`, `PROJECT_MAP.md`, `sw.js`. **Size:** M–L.

### Item 10: Rules in sections, and previous rules

CrossGuns' rules are 28 collapsible sections, and there's a "Previous rules" page. Alex's rules are one text box shown as paragraphs.

**Change:**
1. **Format:** in Club Settings' rules box, a line starting with `## ` starts a section.
   - `rules.html` shows each section as `<details>` with the heading as `<summary>`, all closed at first.
   - It has an "Open all / Close all" toggle.
   - Tapping a section's body closes it, and if its heading has scrolled off, the page scrolls back to it (as CrossGuns does).
   - Text before the first heading shows as an open introduction.
   - Rules with no `## ` show as today.
   - The hint under the rules box in Club Settings explains `## `.
2. **Previous rules:** migration adding `clubs.previous_rules text` and `clubs.previous_rules_until date`.
   - Club Settings gets a tick box under the rules: "Keep the current rules as Previous rules". It is shown only when the rules text changed.
   - `updateClubSettings` copies the old text and today's date before saving.
   - `getClub` returns `previousRules`, `previousRulesUntil`.
   - `rules.html` shows a link, "Previous rules (until 7 Dec 2026)", which opens them in the same layout (`rules.html?previous=1`).
   - Club Settings gets a "Remove previous rules" button.

**Files:** migration, `supabase/functions/alex-api/clubs.ts`, `assets/js/pages/rules.js`, `rules.html`, `assets/js/pages/club-settings.js`, `club-settings.html`, `assets/js/utils/formatters.js` (sections parser), `style.css`, `help-catalog.js`, `docs/API.md`. **Size:** M.

### Item 12: Minimum break for Top Breaks

CrossGuns lists only breaks of 25 or more. In Alex it becomes a choice.

**Change:**
- Migration adding `clubs.min_top_break smallint not null default 0` (0–147; 0 means every break is listed).
- `updateClubSettings` and `getClub` carry `minTopBreak`.
- `getTopBreaks` filters `b.value >= min_top_break`.
- Breaks below it are still recorded and still show in the result dialog; only the Top Breaks list skips them.
- Top Breaks says "Breaks of 25 or more" when it is set.
- Per club, unless question 4 says per competition.

**As built (Phase F):** per competition, as question 4's answer asked. `competitions.min_top_break` is set in the competition dialog (snooker only), and `getTopBreaks` checks each break against its own competition, so a league's knockout stage keeps its own minimum. The Top Breaks note says "Breaks of 50 or more." when every competition listed shares one minimum, and names each competition's minimum when they differ. Phase E's `clubs.min_top_break` was copied to the club's competitions and is no longer read. Dropping the column was declined twice when applying the migration, so it is still there; drop it in a later migration.

**Files:** migration, `clubs.ts`, `stats.ts`, `club-settings.js` / `.html`, `top-breaks.js`, `help-catalog.js`, `docs/API.md`. **Size:** S.

---

## Phase F

### Item 15: Entry fees

ierne planned this (its `docs/plans/feedback-2026-12-10.md` item 3) and hasn't built it yet. It records, per competition and player, whether the entry fee is paid and how.

**Change:**
1. **Migration:**
   - `alex.competitions.entry_fee_cents integer null` (check `>= 0`).
   - `alex.clubs.currency text not null default '€'` (short symbol, up to 3 characters).
   - New table `alex.entry_fees`:
     - `club_id`, `competition_id`, `player_id`, with the primary key on competition and player, and composite FKs inside the club, cascading on competition delete;
     - `paid boolean not null default false`, `amount_cents integer`, `paid_on date`;
     - `method text` (check: `cash`, `bank_transfer`, `card`, `online`, `other`);
     - `paid_by_player_id` (FK, null) or `paid_by_name text` (someone who isn't a player);
     - `note text` (up to 300 characters), `recorded_by text`, `created_at`, `updated_at`.
2. **Server (new module `fees.ts`, club admin only, so POST, not a public GET):**
   - `listEntryFees { compId }` returns the fee, the currency, and every entrant of the competition joined with their fee row (or blanks), plus totals (paid count, amount collected, amount outstanding).
   - `saveEntryFee { compId, playerId, paid, amount, paidOn, method, paidByPlayerId, paidByName, note }`.
   - `upsertCompetition` and `getCompetitions` carry `entryFee` (as an amount; cents are kept on the server only). `updateClubSettings` and `getClub` carry `currency`.
3. **Competitions edit dialog:** "Entry fee" field, optional.
4. **Club Settings:** "Currency" field.
5. **New club-admin page `fees.html` ("Entry fees"):**
   - competition picker;
   - one row per entrant: name, Paid tick, amount, date, method, "paid by" and note;
   - tapping a row opens a dialog filled with the competition's fee and today's date;
   - ticking Paid alone saves straight away with the defaults;
   - totals at the top ("9 of 12 paid · €90 of €120");
   - filter: unpaid only.

   It goes in the menu as `nav-club-admin`, in `CLUB_ADMIN_LINKS`, and in `main.js` `PAGES`. Only club admins and the main admin can see it (question 5).
6. **Players and Competitions:** no changes, so a stray tap can't take a player off a competition. This is the reason ierne gave for a separate page.

**As built:**
- The Paid tick asks before it clears a recorded payment. Details opens the dialog; "Paid by" picks another player or "Someone else…" with a name.
- Unticking Paid keeps the note; a row with neither payment nor note is removed.
- A player who leaves the competition keeps their row, marked "Left", while a payment or note is recorded.
- Totals count entrants only; the amount due is the fee times the number of entrants.
- The competition's meta line on Competitions shows "Entry €10".

**Files:** migration, `supabase/functions/alex-api/fees.ts` (new), `index.ts`, `competitions.ts`, `clubs.ts`, `fees.html` (new), `assets/js/pages/fees.js` (new), `competitions.js`, `club-settings.js` / `.html`, `components/header.html` (menu, then `node scripts/sync-components.mjs`), `account-session.js`, `main.js`, `style.css`, `help-catalog.js`, `docs/API.md`, `PROJECT_MAP.md`, `sw.js`. **Size:** L.

---

## When the shared pattern changes

### Item 16: Reporters edit their own new reports

ierne's plan (10 Dec 2026, item 2) adds `editFeedback` to the shared feedback pattern first (`cursor-sites-shared/feedback/`). The reporter can change the kind and text while the report is `new`, and admins at any time.

**For Alex, once the shared pattern has it:**
- Run `sync-ui.ps1`.
- Port `editFeedback` into `supabase/functions/alex-api/feedback.ts` and its action table in `index.ts`.
- Add the Edit button on `feedback.html` / `assets/js/pages/feedback.js`, as the shared spec describes.
- Update help, `docs/API.md` and `sw.js`, then deploy.

Not started until the shared change exists. **Size here:** S.
