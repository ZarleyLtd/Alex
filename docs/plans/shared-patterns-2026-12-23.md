# Shared patterns: review and plan

Status: **done** (23 Dec 2026), as item 0 of `docs/plans/ladder.md`: the animated logo is in the `sw.js` shell (`alex-shell-v59`), the two docs are written, and the line-ending noise on `feedback-report.js` is cleared.

This plan checks Alex against every `jp-*` shared pattern in `cursor-sites-shared`, using the specs in `ui/`, `installable-app/`, `account/`, `supabase/`, `jp-logo/` and `feedback/`. Alex is the reference app for feedback reports, for sending invites and reset codes, and for Change password, so only small gaps remain. `manage-fixtures.html` is a redirect stub and was left out.

## Where the app stands

| Pattern | State | Notes |
|---|---|---|
| Brief message | Done | Synced; on every page |
| Confirm dialog | Done | Synced; no `window.confirm` left |
| Working indicator | Done | Synced; used for saves, uploads and the result dialog |
| Contextual help | Done | **?** on every page; the catalog has the feedback and account keys |
| Installable app | Done, one gap | `sw.js` doesn't precache `assets/icons/jpLogo-animated.svg` (item 1) |
| User account | Done | Reference app: code dialog, links, preview, Change password, approver and club admin invites with "Not a player" |
| Shared Supabase | Done | `CLAUDE.md` says never `db push`; no service key in the browser |
| JP logo | Done, one gap | The animated SVG isn't in the service-worker shell (item 1) |
| Feedback reports | Done | Reference app |

## Plan

### 1. Precache the animated JP logo (small)

The JP logo spec, step 6, puts the PNG, the SVG, `jp-logo.js` and `jp-logo.css` in the shell. `sw.js` lists all of them except `assets/icons/jpLogo-animated.svg`, which `jp-logo.js` fetches when the logo is tapped. Without it, the replay animation doesn't work offline in the installed app.

- Add `assets/icons/jpLogo-animated.svg` to `SHELL` in `sw.js` and bump `alex-shell-v58` to `v59`.

### 2. Thin pattern docs (small)

`CONVENTIONS.md` and `CONTEXTUAL_HELP.md` (step 7) ask each app for a short doc that points at the canonical spec. Alex has neither.

- Add `docs/UI_BRIEF_MESSAGE.md` and `docs/UI_CONTEXTUAL_HELP.md`, each a few lines linking to `cursor-sites-shared/ui/BRIEF_MESSAGE.md` and `cursor-sites-shared/ui/CONTEXTUAL_HELP.md`. Copy FamilyTree's versions and retarget them: the catalog global and where the **?** buttons sit.

### 3. Housekeeping (small)

`git status` shows `assets/js/components/feedback-report.js` as modified. Its content matches the shared copy; only the line endings differ, left over from the last `sync-ui.ps1` run. Commit it with the next sync, or restore it with `git checkout -- assets/js/components/feedback-report.js`.

## Checked and fine

- Every production page loads the brief message, confirm dialog, working indicator, help engine, JP logo and feedback files, and has the manifest, theme colour and icon tags.
- No `window.confirm`, `alert()` or home-made toast in the page code.
- The Feedback reports notes in `CLAUDE.md` name everything `jp-feedback-review` needs (table, project, bucket, club join, page map, who may report).

## Test

Install the app on a phone, go offline, open any page and tap the footer logo: it should replay.
