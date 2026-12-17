# Alex v1 plan

Status: all six phases built (2026-12-06 to 2026-12-07); next is the owner's first live use. This plan is kept in step with the code.

## Scope decisions (the owner, 2026-12-06)

- **Hero image:** a bundled library plus an optional upload (compressed to about 100 KB), chosen by the main admin when setting up the club.
- **v1 features:** double-elimination, breaks (snooker), handicaps, and player-posted results with approval plus a scorecard photo.
- **Format:** singles only; the schema leaves room for sides or teams later.
- **Separation:** Alex shares nothing with Ierne or CrossGuns and doesn't copy their club-specific rules (no CrossGuns adjusted-break tiebreak).
- **Footer:** the standard "Created by" credit with the JP logo on every page.
- **Hat-tip animation:** an original cartoon of a young Alex (about 1982) tipping his fedora. It plays large on the landing page, small beside the header wordmark (once per session, tap to replay), the still frame doubles as the app icon, and it respects `prefers-reduced-motion`. Reference: `prototypes/hat-tip.html`.

## Defaults (not asked; change if the owner says so)

1. Only the main admin chooses or uploads the hero.
2. Archived competitions don't count against the competition limit.
3. The first hero library is original illustrations; real pool photos can be added later.
4. No public list of clubs.
5. Club admins may appoint other club admins and approvers for their own club; only the main admin can make main admins.

## Where each part comes from

- **theGolfApp:** clubs from `?club=`, the page lock, the main admin's club page, Connect accounts (one account, many clubs).
- **ierne-snooker:** competitions, round codes, byes, generation, standings and tiebreaks, results workflow, slips, breaks, handicaps, contextual help, one JS file per page.
- **PubliiCrossguns:** nav, fixture rows, admin dialogs; 1 point per frame won as a scoring option.

## Data model (schema `alex`)

See `supabase/migrations/`. Every row has `club_id`; composite foreign keys keep rows inside their club. Knockout placeholders are `fixtures.slot_a` / `slot_b` (`wo:`, `lo:`, `bye`) instead of ierne-snooker's fake player rows. Buckets: `alex-heroes` (public) and `alex-result-slips` (private, signed URLs).

## Pages

- **Landing (no club):** enter a club ID, reopen the last club, your clubs when connected; the large hat-tip.
- **Public (need a club):** Home (hero, notes, current competitions with standings or bracket), Standings, Fixtures, Results, Top Breaks, Handicaps, Rules.
- **Club admin:** Competitions (groups, rosters, generate), Players, Fixtures, Bulk Players, Bulk Fixtures, Accounts, Club Settings, Approvals.
- **Main admin:** `master-clubs.html` (clubs, limits, hero, status, first club admin invite) and `master-accounts.html`.

## Phases

1. **Foundations** — done 2026-12-07. Repo, docs, schema (`create_alex_schema`, `defer_alex_composite_fks`), the whole `alex-api` (accounts, clubs with limits, players, competitions, generation, results, approvals, slips, breaks, handicaps, standings), deployed and checked end to end with a throwaway club (53 checks). First main-admin invite created.
2. **Clubs and theme** — done 2026-12-07. Stylesheet and components (with `scripts/sync-components.mjs`), `?club=` handling and the page lock, account chrome with club roles, contextual help, the master Clubs page with limits, the hero picker and upload and the first club admin invite, the landing and Home pages, the JP footer and the hat-tip. Hero library: six original illustrations (baize and the D, the pack, middle pocket, under the lights, nine-ball and eight-ball racks).
3. **Leagues** — done 2026-12-07. Standings, Fixtures (filters, result entry, club admin add/edit/delete), Results, the result dialog (enter, change, clear, approve), Competitions admin (list against the limit, create/edit, archive, delete with typed confirm, groups, who plays with groups or seeds, generate or delete fixtures) and Players admin (against the limit, add one or several, retire, delete). Home competition cards link to Standings (leagues) or Fixtures (brackets).
4. **Knockouts and double-elimination** — done 2026-12-07. Fixtures opens a bracket on a drawn Draw view (round columns; winners side, losers side and finals for a double elimination; champion once decided) with a List view; round and match names from the codes; the grand final rematch shows only when the losers-side finalist wins the grand final; custom playoff matches (`CP-n`, e.g. third place, prefilled with the semi-final losers) whose sides are players or the winner or loser of a draw match. `upsertFixture` now fills a playoff side at once when its feeding match is already played.
5. **Results workflow** — done 2026-12-07. The result dialog adds the scorecard photo (compressed, upload then commit at once) and snooker breaks, both saved as added; Approvals page and a waiting count on Home for approvers; Top Breaks; Handicaps (current, history, club admin edits; competitions can be marked handicapped to show them beside names); Club Settings (including player results and the change window) and a Rules page; Accounts (roles, player and helper invites, reset codes, removing members, cancelling codes). The shared dialog gained an `onClose` hook.
6. **Polish** — done 2026-12-07. Installable app (icons, `manifest.json`, `sw.js` network-first with an offline shell; the installed app reopens the last club, and the footer's "Open another club" goes to the landing page); bulk loaders (Players already adds several at once; Competitions gains "Paste fixtures" for leagues: week, player, opponent, optional date and group per line); the main admin's All accounts page (`master-accounts.html`: main admin rights, disable, reset codes, add to a club, main admin invites); a shared `CodeDialog` for new codes; full help catalog coverage; `scripts/verify-api.mjs`, a read-only check of the deployed function.

## After v1 (owner's requests, 2026-12-07)

- Result dialog: score set with rack buttons (reds for snooker, pool balls for pool) instead of typing; slightly larger names.
- Fixtures: tap the v (list) or a name (draw) to enter a result; the Result, Change and Edit buttons are gone. Adding, editing and deleting fixtures moved to a club-admin page, `manage-fixtures.html` (since feedback-2026-12-16 item 4, the competition's Fixtures tab on `competitions.html`).
- Draw view: connector lines run from each match to the name it feeds in the next round (ierne-snooker style).
- **Handicaps per game type** (2026-12-07): migration `alex_handicaps_per_game` adds `game_type`, `reason` and `set_by` to `alex.handicaps` (one per player, game type and date). A handicapped competition uses its own game's handicaps. The Handicaps page has a game picker and shows the history with reasons to everyone.
- Double elimination: no bye matches on the losers side (a player without an opponent goes straight through). Fixtures list: no dates; byes keep an inactive v. Dates read like 7 Dec 2026 on every device. Clearing a result clears its date.
- Invites: Share sends one message (WhatsApp etc.) with the link, the code and the steps; the link carries `?invite=<code>` and opens Register (or Join, when connected) with the code filled in. Reset codes work the same way: the link carries `?reset=<code>&handle=<nickname>` and opens Reset password with both filled in. Register, reset and change password ask for the password twice.
- New club flow: the main admin invites a club admin with no player; the club admin later links themselves (Players: "This is me" when adding a player, or Accounts: "Plays as"). Club admins can link or unlink any member (`setMemberPlayer`).
- Leagues have no bye fixtures (migration `alex_show_sit_outs` removed the unplayed ones). The competition setting `show_sit_outs` (on by default) lists who sits out under each week on Fixtures.

## Outside this repo (approved 2026-12-06)

- Migrations on the shared Apps project (schema `alex` and `alex-*` buckets only, via `apply_migration`).
- Deploying `alex-api` with `--no-verify-jwt`.
- Public GitHub repo `ZarleyLtd/Alex` with Pages at `https://zarleyltd.github.io/Alex/`.
- `cursor-sites-shared`: Alex in the CLAUDE.md app table and in the `sync-ui.ps1` target lists.
