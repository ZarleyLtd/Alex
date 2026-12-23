-- Ladder competitions (docs/plans/ladder.md).
-- A ladder ranks its players in one list. A player challenges someone a few places above them; a
-- challenge is a fixture (stage 'ladder', in the competition's one group 'ko') with a row here.
-- The ladder order is never stored: it is worked out by replaying the results in the order they
-- were posted, from the starting order (competition_players.seed).

alter table alex.competitions drop constraint competitions_type_check;
alter table alex.competitions add constraint competitions_type_check
  check (competition_type in ('league', 'knockout', 'double-eliminator', 'ladder'));

alter table alex.competitions add column ladder_rules jsonb null;
alter table alex.competitions add constraint competitions_ladder_rules_object
  check (ladder_rules is null or jsonb_typeof(ladder_rules) = 'object');
comment on column alex.competitions.ladder_rules is
  'A ladder''s rules: range, playDays, maxOpen, move (leapfrog|swap), protectDays, againDays, prizes [{name, date}], mostDays, climber, mostPlayed.';

alter table alex.fixtures drop constraint fixtures_stage_check;
alter table alex.fixtures add constraint fixtures_stage_check
  check (stage in ('group', 'knockout', 'ladder'));

create table alex.ladder_challenges (
  fixture_id uuid primary key references alex.fixtures (fixture_id) on delete cascade,
  club_id text not null,
  competition_id uuid not null,
  challenger_pos smallint not null,
  defender_pos smallint not null,
  move_rule text not null,
  play_by date not null,
  awarded boolean not null default false,
  created_by text null,
  created_at timestamptz not null default now(),
  constraint ladder_challenges_comp_fk foreign key (club_id, competition_id)
    references alex.competitions (club_id, competition_id) on delete cascade,
  constraint ladder_challenges_move_check check (move_rule in ('leapfrog', 'swap')),
  constraint ladder_challenges_pos_check check (defender_pos >= 1 and challenger_pos > defender_pos)
);

comment on table alex.ladder_challenges is
  'One row per ladder challenge (its fixture: player A challenges player B). Positions as when it was made; move_rule as the ladder''s rule then; awarded when a club admin decided an overdue challenge.';

create index ladder_challenges_comp_idx on alex.ladder_challenges (competition_id);

alter table alex.ladder_challenges enable row level security;
