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
| `.../stats.ts` | Standings with tiebreaks, top breaks, handicaps |
| `.../storage.ts` | Storage helpers for both buckets |

## Docs

| Path | What |
|---|---|
| `CLAUDE.md` | Working guide and v1 decisions |
| `docs/API.md` | Full API contract |
| `docs/plans/alex-v1.md` | Plan, defaults and phase status |
| `prototypes/hat-tip.html` | Reference prototype of the hat-tip animation |

## Frontend

Built in phase 2 onward; this section grows with it.
