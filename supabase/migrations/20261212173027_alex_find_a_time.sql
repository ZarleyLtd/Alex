-- Find a time: players arrange their match time in turns (feedback-2026-12-12 item 5).

alter table alex.clubs
  add column opening_hours jsonb null,
  add constraint clubs_opening_hours_object check (opening_hours is null or jsonb_typeof(opening_hours) = 'object');

comment on column alex.clubs.opening_hours is
  'Opening hours per weekday for Find a time: {"0": {"open": true, "from": 12, "to": 22}, ...} with 0 = Sunday; matches start on the hour from "from" to "to" - 1. Null: players can''t arrange match times.';

alter table alex.fixtures
  add column match_time time null,
  add constraint fixtures_match_time_hour check (match_time is null or (extract(minute from match_time) = 0 and extract(second from match_time) = 0));

comment on column alex.fixtures.match_time is
  'Start time (club local, on the hour) with match_date; set by Find a time or on Manage fixtures.';

create table alex.fixture_schedules (
  fixture_id uuid primary key references alex.fixtures (fixture_id) on delete cascade,
  club_id text not null,
  status text not null default 'open',
  turns jsonb not null default '[]'::jsonb,
  agreed_date date null,
  agreed_hour smallint null,
  agreed_by uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fixture_schedules_status_check check (status in ('open', 'agreed', 'cancelled')),
  constraint fixture_schedules_turns_array check (jsonb_typeof(turns) = 'array'),
  constraint fixture_schedules_hour_check check (agreed_hour is null or agreed_hour between 0 and 23)
);

comment on table alex.fixture_schedules is
  'Find a time: the turns of the two players arranging a match. turns = [{no, playerId, kind: offer|narrow, slots: [{d, h, s: free|maybe}], at}]. Read and written by alex-api only.';

create index fixture_schedules_club_idx on alex.fixture_schedules (club_id, status);

alter table alex.fixture_schedules enable row level security;
