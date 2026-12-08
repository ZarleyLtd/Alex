-- Leagues no longer have bye fixtures: whoever has no match in a week sits out, and the
-- Fixtures page can list them (per competition: show_sit_outs).
alter table alex.competitions
  add column show_sit_outs boolean not null default true;

-- Remove the unplayed bye fixtures already made for leagues.
delete from alex.fixtures f
 using alex.competitions c
 where c.competition_id = f.competition_id
   and c.competition_type = 'league'
   and f.slot_b = 'bye'
   and f.score_a is null;
