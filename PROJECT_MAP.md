# Alex project map

Static site at the repo root, served by GitHub Pages (`https://zarleyltd.github.io/Alex/?club=<id>`). Backend: Edge Function `alex-api` on the shared Supabase Apps project, schema `alex`.

## Backend

| Path | What |
|---|---|
| `supabase/config.toml` | Function settings (`verify_jwt = false`) |
| `supabase/migrations/` | Schema `alex` migrations, named by the version the remote recorded |
| `supabase/functions/alex-api/index.ts` | Router: GET and POST action tables, envelope, errors |
| `.../db.ts` | Postgres connection, `ApiError`, value parsers, game and competition types |
| `.../accounts.ts` | Connect accounts, sessions, roles, invites, member management |
| `.../clubs.ts` | Club info, main-admin club management, hero images, settings, limits |
| `.../players.ts` | Players, rosters, bulk add |
| `.../competitions.ts` | Competitions, groups, rosters, archive |
| `.../engine.ts` | Pure fixture generation (round-robin, knockout, double-elimination) and slot labels |
| `.../fixtures.ts` | Fixtures, bracket feeds, results, approvals, result slips, breaks |
| `.../ladder.ts` | Pure ladder engine: rules defaults, replay of the order from the starting order and decided challenges, days at the top, protection, rematch limit, who may challenge whom, what a late or changed result rewrites (`impactOf`) |
| `.../ladders.ts` | Ladder actions: `getLadder`, `makeChallenge`, `cancelChallenge`, `awardChallenge`, `setLadderOrder` |
| `.../schedule.ts` | Find a time: the two players offer, narrow and agree a match time in turns |
| `.../stats.ts` | Standings with tiebreaks, top breaks, handicaps |
| `.../fees.ts` | Entry fees per competition and player (club admin) |
| `.../feedback.ts` | Feedback reports: send, list, view, review status, delete (who may send: `mayReport`) |
| `.../storage.ts` | Storage helpers for the hero, result-slip and feedback buckets |

## Docs

| Path | What |
|---|---|
| `CLAUDE.md` | Working guide and v1 decisions |
| `docs/API.md` | Full API contract |
| `docs/plans/alex-v1.md` | Plan, defaults and phase status |
| `docs/plans/parity-and-standings.md` | Plan: features taken from ierne-snooker and CrossGuns, and the standings review (shared places, no name tiebreak) |
| `docs/plans/ladder.md` | Plan: Ladder competitions (challenges, prizes, days at the top), with the shared-patterns gaps as item 0 |
| `docs/UI_BRIEF_MESSAGE.md`, `docs/UI_CONTEXTUAL_HELP.md` | Where the shared brief message and contextual help patterns live in Alex |
| `docs/plans/feedback-reports.md` | Plan for in-app bug and idea reports and the review skill |
| `docs/plans/feedback-<date>.md` | Work packages written by the shared `jp-feedback-review` skill from the reports |
| `prototypes/hat-tip.html` | Reference prototype of the hat-tip animation |
| `prototypes/hat-tip-photo.html` | Prototype of the hat-tip redrawn after a photo of Alex (feedback-2026-12-10 item 1), with the current one for comparison |
| `prototypes/hat-tip-frames.html` | Prototype of the hat-tip from the owner's six-frame drawing `prototypes/Alex_tip_hat_simple.svg` (`Alex_simple_still.svg` is its first frame), played once per tap (feedback-2026-12-10 item 1) |
| `prototypes/index-frames.html`, `prototypes/hat-tip-frames.js` | Copy of the landing page and Home with the six-frame Alex (whole frame) in the header and landing; `hat-tip-frames.js` is a drop-in for `hat-tip.js` (feedback-2026-12-10 item 1) |
| `prototypes/ladder.html` | Prototype of Ladder competitions: ladder, challenges, prizes and history, rules, starting order, simulated over a made-up season (`docs/plans/ladder.md`) |

## Frontend

| Path | What |
|---|---|
| `index.html` | Landing page (no `?club=`: open a club, your clubs, Connect, the large hat-tip) and the club's Home (hero, notes, competitions; a league's knockout stage shows under its card) |
| `standings.html` | League tables per group (competition picker, your row highlighted, results awaiting approval starred). For a ladder (`ladder-view.js`): the ladder with Challenge buttons, position chart, prizes, days at the top, other awards and the rules in words |
| `fixtures.html` | A competition's matches: brackets open on the drawn Draw view (with a List view), leagues list by week with filters (group, to play or played, my matches); on a losers side, a player's first match shows the winners side match they came from; tap the v or a name to enter a result. A ladder lists its open challenges by play-by date, with Withdraw for the challenger and Award or Call off for club admins once overdue. No admin buttons: club admins get a Manage link to the competition's Fixtures tab |
| `manage-fixtures.html` | Retired (feedback-2026-12-16 item 4): sends old links to `competitions.html?comp=<id>&tab=fixtures`, keeping `?club=` |
| `results.html` | Played matches (a ladder's decided challenges too), newest first, grouped by date; filters for group (a league with several groups) and My matches |
| `competitions.html` | Club admin: competitions against the limit; create, archive, delete (only when empty), order with Up and Down under Manage; manage view (`?comp=`) with Edit renaming in place and one Save (at the right of the page head) for the name, General and Players, in tabs (`&tab=`): General (every setting but the name: format, game, match length, scoring, dates, notes, entry fee, smallest listed break, a knockout's league; a league's knockout stages), Players (groups, who plays: group or tick and seed, players in it listed first; players on fixtures are locked in), Fixtures (generate or delete fixtures, then every match by round from `fixture-admin.js`). A ladder has General (with its rules and prize dates) and Players (who is on and the starting order: up and down, random draw or by handicap; after the start new players join at the bottom), and no Fixtures tab |
| `fees.html` | Club admin: entry fees per competition: who has paid, totals, an Unpaid only filter; tick Paid or open Details (amount, date, how, who paid, note) |
| `players.html` | Club admin: players against the limit; add one or several ("This is me" links a new player to your own account), rename, retire, delete |
| `approvals.html` | Approvers: player-posted results waiting, approve or check (photo, breaks, correct the score) |
| `top-breaks.html` | Highest breaks, whole club or one snooker competition (a league with several groups adds a group picker; a league with a knockout stage adds Include the knockout; each competition can set the smallest break it lists) |
| `handicaps.html` | Handicaps per game type (picker, `?game=`): current and history with reasons for everyone; club admins add, change and delete |
| `rules.html` | The club's rules: `## ` lines become sections that open and close (Open all / Close all); `?previous=1` shows the previous rules |
| `player.html` | One player (`?player=<id>`), reached from names on Standings, Top Breaks, Handicaps, Players and the account menu's My page: competitions with record and place, matches to play and played, best breaks, handicaps |
| `404.html` | Page not found (GitHub Pages serves it for unknown addresses): back to the last club, or open a club |
| `club-settings.html` | Club admin: short name, venue, contact, default game, notes, rules (keep or remove the previous rules), player results, the change window, the currency for entry fees, and Find a time with opening hours per weekday |
| `club-accounts.html` | Club admin: members, roles and who each plays as (link or unlink, yourself included), player and helper invite codes, reset codes, remove from club, cancel codes |
| `master-clubs.html` | Main admin: clubs with usage against limits, create/edit (limits, default game, status, hero picker and upload), first club admin invite, delete |
| `feedback.html` | Reports: bugs and ideas sent with the report button. Reporters see their own with status and note; the main admin sees all, opens one (pictures, captured details, Open this page) and sets status and a reply, or deletes it; the plan pointer is filled in by the review skill |
| `master-accounts.html` | Main admin: every account with its clubs; main admin rights, disable or enable, reset codes, add to a club, main admin invites |
| `manifest.json`, `sw.js` | Installable app: manifest, and a network-first service worker that precaches the shell (bump `alex-shell-vN` when the shell changes) |
| `assets/icons/` | App icons (`icon.svg`, `icon-192.png`, `icon-512.png`): the hat-tip still on mahogany |
| `components/` | `head` (with `robots` noindex: there is no public list of clubs), `header` (wordmark, hat-tip, account chip, help, menu), `footer` (JP credit), `scripts`; copied into pages by `scripts/sync-components.mjs` |
| `assets/css/style.css` | Theme (baize, mahogany, brass, ivory) and every layout; themes the synced components; loaded last |
| `assets/css/hat-tip.css` | Hat-tip keyframes |
| `assets/css/contextual-help.css` | Help hint and popover |
| `assets/js/config/app-config.js` | Function URL, current club (`init`, cache, last club), `pageUrl` |
| `assets/js/utils/api-client.js` | `get` / `post` to `alex-api`; errors carry `.code` |
| `assets/js/utils/account-session.js` | Connect accounts, roles per club, account dialogs and menu, `gatePage`, shared `openDialog` |
| `assets/js/utils/require-club.js` | Page lock for club pages (`club-invalid`) |
| `assets/js/utils/preserve-club-param.js` | Keeps `?club=` on links to app pages |
| `assets/js/utils/formatters.js` | Escaping, game and format labels, frames vs racks, "x of y" |
| `assets/js/utils/hero-library.js` | Bundled hero images and which one a club shows |
| `assets/js/utils/image-compress.js` | Browser JPEG compression (about 100 KB) |
| `assets/js/utils/league.js` | Competition picker and `?comp=` (remembered per club), league and knockout-stage links, round headings, fixture rows, who may enter a result, best-of and scoring text |
| `assets/js/components/fixture-admin.js` | `FixtureAdmin.mount`: a competition's matches on its Fixtures tab; tap the v to edit or delete one (date, time, best of; a league's week and players), add a league fixture (players with no match that week first), put back a draw match the draw waits on (Add match), or a playoff match, Stop arranging, and the draw check (`drawProblems`); tap a player's name to replace or swap them (`swapFixturePlayer`); a Best of on each round heading (`setRoundBestOf`). No result entry |
| `assets/js/components/find-time.js` | Find a time dialog (offer hours, tick to narrow or agree, share by WhatsApp or link; Add to calendar, chosen for the phone, once agreed); opened from the result dialog or `fixtures.html?find=<fixtureId>` |
| `assets/js/components/ladder-view.js` | The ladder on Standings: the ladder list with Challenge (and Challenge for a player for club admins), the position chart below it (with a second player to compare), the challenge and share dialogs, prizes, days at the top, awards, rules in words |
| `assets/js/components/result-dialog.js` | Enter, change, clear or approve a result; who entered and approved it; handicaps as on the date played (handicapped competitions); scorecard photo and (snooker) breaks, saved as they are added |
| `assets/js/components/code-dialog.js` | Shows a new invite or reset code once. Share sends one message with the link (`?invite=<code>`, or `?reset=<code>&handle=<nickname>` for a reset), the code and what to do; Copy code as well |
| `assets/js/components/bracket.js` | Draws a knockout or double elimination as round columns (winners side, losers side, finals), playoffs and the champion; `drawLines` adds the connector lines from each match to the name it feeds; on phones one round at a time, with a round bar (‹ ›) |
| `assets/js/utils/help-catalog.js` | Contextual help copy (`AlexHelpCatalog`) |
| `assets/js/components/site-nav.js` | Menu toggle, active item, club name in the header, back to top |
| `assets/js/components/hat-tip.js` | The hat-tip cartoon (inline SVG) and when it plays |
| `assets/js/components/contextual-help.js` | Click-to-target help (copied from ierne-snooker) |
| `assets/js/components/feedback-report.js`, `assets/css/feedback-report.css` | Feedback reports: the floating button, screen capture and report dialog. Synced from `cursor-sites-shared/feedback/`; never edit here |
| `assets/js/config/feedback-config.js` | Alex's settings for the report button: who may report (main admin), sending with `submitFeedback`, the Reports link, and the dialog's Alex classes |
| `assets/js/vendor/modern-screenshot.js` | Screenshot library (MIT), synced with the report button and loaded by it on first use |
| `assets/js/pages/*.js` | One module per page (`home`, `standings`, `fixtures`, `results`, `competitions`, `players`, `approvals`, `top-breaks`, `handicaps`, `rules`, `club-settings`, `club-accounts`, `master-clubs`, `master-accounts`, `feedback`, `not-found`, `player`, `fees`) |
| `assets/js/main.js` | Router |
| `assets/images/heroes/` | Hero library (original SVG illustrations) |
| `assets/images/alex-hat-tip.svg` | Still frame of the hat-tip |
| Synced, never edited here | `brief-message`, `confirm-dialog`, `working-indicator` (js and css), `jp-logo` (js, css, icons) |
| `scripts/sync-components.mjs` | Copies `components/*.html` into the pages |
| `scripts/verify-api.mjs` | Read-only check of the deployed `alex-api` (`--club <id>` also reads that club) |
| `scripts/check-ladder.mjs` | Worked examples and random seasons through `ladder.ts` (moves, days at the top, protection, rematches, eligibility; `--trials`) |
| `scripts/check-double-elim.mjs` | Plays out many double-elimination draws of every size and counts losers-side rematches (`--trials`, `--min`, `--max`) |
| `serve.json` | Local `npx serve` settings (clean URLs off, so `?club=` survives) |
