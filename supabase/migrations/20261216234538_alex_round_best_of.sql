-- Best of per round (feedback-2026-12-16 item 7): a competition's default best of for each round,
-- keyed as the pages group rounds (W1, LR2, WF, LF, GF, QF, SF, L16, F; league weeks w3).
-- Used when fixtures are generated; a single match can still set its own best_of.
alter table alex.competitions
  add column if not exists round_best_of jsonb not null default '{}'::jsonb;

comment on column alex.competitions.round_best_of is
  'Best of per round key (e.g. {"WF":5,"GF":5}); fixtures generated for that round take it. Rounds not listed use best_of.';
