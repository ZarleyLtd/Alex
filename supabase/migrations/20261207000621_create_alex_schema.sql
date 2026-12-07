-- Alex: multi-club snooker and pool tournaments.
--
-- Schema `alex` is private: it is not on the API's Exposed Schemas list. The
-- `alex-api` Edge Function reads and writes it over a direct Postgres
-- connection. RLS is on for every table with no policies, so anon and
-- authenticated roles are denied.
--
-- Every row belongs to a club (the tenant). Composite foreign keys on
-- (club_id, ...) stop a row in one club pointing at another club's players
-- or competitions.

create schema if not exists alex;

-- ---------------------------------------------------------------------------
-- Clubs
-- ---------------------------------------------------------------------------

create table alex.clubs (
  club_id text primary key,
  name text not null,
  short_name text null,
  venue text null,
  contact text null,
  default_game text not null default 'snooker',
  max_competitions integer not null default 0,
  max_players integer not null default 0,
  hero_key text null,
  hero_path text null,
  notes text null,
  rules text null,
  player_results boolean not null default true,
  result_window_hours integer not null default 24,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint clubs_id_format check (club_id ~ '^[a-z0-9][a-z0-9-]{1,29}$'),
  constraint clubs_name_not_blank check (btrim(name) <> ''),
  constraint clubs_default_game_check
    check (default_game in ('snooker', 'pool-8', 'pool-9', 'pool-10', 'blackball')),
  constraint clubs_limits_check check (max_competitions >= 0 and max_players >= 0),
  constraint clubs_window_check check (result_window_hours between 0 and 720),
  constraint clubs_status_check check (status in ('active', 'suspended'))
);

comment on column alex.clubs.max_competitions is
  'Most competitions that are not archived. 0 = unlimited. Enforced by alex-api.';
comment on column alex.clubs.max_players is
  'Most active players. 0 = unlimited. Enforced by alex-api.';
comment on column alex.clubs.hero_key is
  'Key of a bundled hero image (assets/images/heroes). Used when hero_path is null.';
comment on column alex.clubs.hero_path is
  'Object path of an uploaded hero image in bucket alex-heroes. Wins over hero_key.';
comment on column alex.clubs.player_results is
  'When true, a connected player may post the result of their own match.';
comment on column alex.clubs.result_window_hours is
  'Hours after a result is first posted during which the players can still edit it.';

-- ---------------------------------------------------------------------------
-- Players
-- ---------------------------------------------------------------------------

create table alex.players (
  player_id uuid primary key default gen_random_uuid(),
  club_id text not null references alex.clubs (club_id) on delete cascade,
  player_name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint players_club_player_unique unique (club_id, player_id),
  constraint players_name_not_blank check (btrim(player_name) <> '')
);

create unique index players_club_name_unique
  on alex.players (club_id, lower(btrim(player_name)));

-- ---------------------------------------------------------------------------
-- Accounts (Connect-style: nickname + password, invite-based registration)
-- ---------------------------------------------------------------------------
-- One account can belong to any number of clubs. accounts.is_admin is the
-- main admin (every club, plus the master pages). Per club, account_clubs.role
-- is 'admin' (club admin), 'approver' or 'player'. A club admin or approver
-- need not be linked to a player; a 'player' membership must be.

create table alex.accounts (
  id uuid primary key default gen_random_uuid(),
  handle text not null,
  password_hash text not null,
  is_admin boolean not null default false,
  disabled_at timestamptz null,
  last_seen_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint accounts_handle_unique unique (handle),
  constraint accounts_handle_format check (handle ~ '^[a-z0-9]{3,20}$')
);

comment on column alex.accounts.handle is
  'Public username, shown in the UI as "Nickname". Lowercase letters/digits, 3-20 chars.';

create table alex.account_clubs (
  account_id uuid not null references alex.accounts (id) on delete cascade,
  club_id text not null references alex.clubs (club_id) on delete cascade,
  player_id uuid null,
  role text not null default 'player',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (account_id, club_id),
  constraint account_clubs_role_check check (role in ('player', 'approver', 'admin')),
  constraint account_clubs_player_role check (role <> 'player' or player_id is not null),
  constraint account_clubs_player_unique unique (club_id, player_id),
  constraint account_clubs_player_fk foreign key (club_id, player_id)
    references alex.players (club_id, player_id)
);

create index account_clubs_club_idx on alex.account_clubs (club_id);

create table alex.invites (
  id uuid primary key default gen_random_uuid(),
  purpose text not null,
  code_hash text not null,
  club_id text null references alex.clubs (club_id) on delete cascade,
  player_id uuid null,
  role text null,
  make_admin boolean not null default false,
  account_id uuid null references alex.accounts (id) on delete cascade,
  issued_by uuid null references alex.accounts (id) on delete set null,
  used_by uuid null references alex.accounts (id) on delete set null,
  label text null,
  expires_at timestamptz not null,
  used_at timestamptz null,
  created_at timestamptz not null default now(),
  constraint invites_code_hash_unique unique (code_hash),
  constraint invites_purpose_check check (purpose in ('invite', 'reset')),
  constraint invites_role_check check (role is null or role in ('player', 'approver', 'admin')),
  constraint invites_player_fk foreign key (club_id, player_id)
    references alex.players (club_id, player_id) on delete cascade
);

create index invites_club_pending_idx on alex.invites (club_id) where used_at is null;

create table alex.sessions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references alex.accounts (id) on delete cascade,
  token_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz null,
  constraint sessions_token_hash_unique unique (token_hash)
);

create index sessions_account_idx on alex.sessions (account_id);

-- ---------------------------------------------------------------------------
-- Competitions, groups and rosters
-- ---------------------------------------------------------------------------

create table alex.competitions (
  competition_id uuid primary key default gen_random_uuid(),
  club_id text not null references alex.clubs (club_id) on delete cascade,
  name text not null,
  competition_type text not null default 'league',
  game_type text not null default 'snooker',
  parent_competition_id uuid null
    references alex.competitions (competition_id) on delete set null,
  best_of smallint not null default 3,
  points_per_win smallint not null default 2,
  points_per_frame smallint not null default 0,
  use_handicaps boolean not null default false,
  starts_on date null,
  ends_on date null,
  is_current boolean not null default false,
  archived_at timestamptz null,
  display_order integer not null default 0,
  notes text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint competitions_club_comp_unique unique (club_id, competition_id),
  constraint competitions_name_not_blank check (btrim(name) <> ''),
  constraint competitions_type_check
    check (competition_type in ('league', 'knockout', 'double-eliminator')),
  constraint competitions_game_check
    check (game_type in ('snooker', 'pool-8', 'pool-9', 'pool-10', 'blackball')),
  constraint competitions_best_of_check
    check (best_of between 1 and 25 and best_of % 2 = 1),
  constraint competitions_points_check
    check (points_per_win between 0 and 10 and points_per_frame between 0 and 10),
  constraint competitions_not_own_parent
    check (parent_competition_id is null or parent_competition_id <> competition_id)
);

comment on column alex.competitions.points_per_win is
  'League points for a match win (2 = ierne-snooker style).';
comment on column alex.competitions.points_per_frame is
  'League points per frame or rack won (1 = CrossGuns style).';

create index competitions_club_idx
  on alex.competitions (club_id, archived_at, display_order);
create index competitions_parent_idx
  on alex.competitions (parent_competition_id) where parent_competition_id is not null;

create table alex.competition_groups (
  competition_id uuid not null,
  group_id text not null,
  club_id text not null,
  name text not null,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (competition_id, group_id),
  constraint competition_groups_comp_fk foreign key (club_id, competition_id)
    references alex.competitions (club_id, competition_id) on delete cascade,
  constraint competition_groups_id_format
    check (group_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$')
);

create table alex.competition_players (
  competition_id uuid not null,
  player_id uuid not null,
  club_id text not null,
  group_id text not null,
  seed integer null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (competition_id, player_id),
  constraint competition_players_comp_fk foreign key (club_id, competition_id)
    references alex.competitions (club_id, competition_id) on delete cascade,
  constraint competition_players_group_fk foreign key (competition_id, group_id)
    references alex.competition_groups (competition_id, group_id) on update cascade,
  constraint competition_players_player_fk foreign key (club_id, player_id)
    references alex.players (club_id, player_id) on delete cascade
);

create index competition_players_group_idx
  on alex.competition_players (competition_id, group_id);
create index competition_players_player_idx
  on alex.competition_players (club_id, player_id);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
-- A side holds a real player (player_x_id), a bracket feed (slot_x), or both.
-- slot_x is 'wo:<round code>' (winner of), 'lo:<round code>' (loser of) or
-- 'bye' (side B only). A feed stays on the row after its player is filled in,
-- so clearing the feeding result can put the placeholder back.
-- result_approved is false while a player-posted score waits for a club admin
-- or approver. Unapproved scores still count in standings.

create table alex.fixtures (
  fixture_id uuid primary key default gen_random_uuid(),
  club_id text not null,
  competition_id uuid not null,
  group_id text null,
  stage text not null default 'group',
  round_label text not null default '',
  round_name text null,
  player_a_id uuid null,
  player_b_id uuid null,
  slot_a text null,
  slot_b text null,
  match_date date null,
  score_a smallint null,
  score_b smallint null,
  best_of smallint not null default 3,
  sort_order integer not null default 0,
  result_entered_by text null,
  result_entered_account uuid null references alex.accounts (id) on delete set null,
  result_posted_at timestamptz null,
  result_approved boolean not null default true,
  result_approved_by text null,
  result_approved_at timestamptz null,
  result_slip_path text null,
  result_slip_mime text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fixtures_comp_fk foreign key (club_id, competition_id)
    references alex.competitions (club_id, competition_id) on delete cascade,
  constraint fixtures_group_fk foreign key (competition_id, group_id)
    references alex.competition_groups (competition_id, group_id) on update cascade,
  constraint fixtures_player_a_fk foreign key (club_id, player_a_id)
    references alex.players (club_id, player_id),
  constraint fixtures_player_b_fk foreign key (club_id, player_b_id)
    references alex.players (club_id, player_id),
  constraint fixtures_stage_check check (stage in ('group', 'knockout')),
  constraint fixtures_group_required check (stage = 'knockout' or group_id is not null),
  constraint fixtures_side_a_present check (player_a_id is not null or slot_a is not null),
  constraint fixtures_side_b_present check (player_b_id is not null or slot_b is not null),
  constraint fixtures_slot_a_format
    check (slot_a is null or slot_a ~ '^(wo|lo):[A-Za-z0-9-]{1,20}$'),
  constraint fixtures_slot_b_format
    check (slot_b is null or slot_b = 'bye' or slot_b ~ '^(wo|lo):[A-Za-z0-9-]{1,20}$'),
  constraint fixtures_bye_has_no_player
    check (slot_b is distinct from 'bye' or player_b_id is null),
  constraint fixtures_distinct_players
    check (player_a_id is null or player_b_id is null or player_a_id <> player_b_id),
  constraint fixtures_scores_paired check ((score_a is null) = (score_b is null)),
  constraint fixtures_scores_range
    check (score_a is null or (score_a between 0 and 99 and score_b between 0 and 99)),
  constraint fixtures_best_of_check check (best_of between 1 and 25 and best_of % 2 = 1)
);

comment on column alex.fixtures.result_entered_by is
  'Display name of who last saved the score: "Admin", an approver, or the player.';
comment on column alex.fixtures.result_posted_at is
  'When the score was first posted. Starts the club''s player edit window.';
comment on column alex.fixtures.result_slip_path is
  'Object path of the committed scorecard photo in bucket alex-result-slips.';

create index fixtures_comp_group_idx on alex.fixtures (competition_id, group_id);
create index fixtures_club_date_idx on alex.fixtures (club_id, match_date);
create index fixtures_player_a_idx on alex.fixtures (club_id, player_a_id);
create index fixtures_player_b_idx on alex.fixtures (club_id, player_b_id);
create index fixtures_pending_idx on alex.fixtures (club_id) where result_approved = false;
create unique index fixtures_knockout_round_unique
  on alex.fixtures (competition_id, round_label) where stage = 'knockout';

-- ---------------------------------------------------------------------------
-- Handicaps and breaks
-- ---------------------------------------------------------------------------

create table alex.handicaps (
  handicap_id uuid primary key default gen_random_uuid(),
  club_id text not null,
  player_id uuid not null,
  handicap integer not null,
  effective_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint handicaps_player_fk foreign key (club_id, player_id)
    references alex.players (club_id, player_id) on delete cascade,
  constraint handicaps_player_date_unique unique (player_id, effective_date),
  constraint handicaps_range check (handicap between -200 and 200)
);

create index handicaps_club_idx on alex.handicaps (club_id, player_id, effective_date desc);

create table alex.breaks (
  break_id uuid primary key default gen_random_uuid(),
  club_id text not null,
  fixture_id uuid not null references alex.fixtures (fixture_id) on delete cascade,
  player_id uuid not null,
  value smallint not null,
  entered_by text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint breaks_player_fk foreign key (club_id, player_id)
    references alex.players (club_id, player_id) on delete cascade,
  constraint breaks_value_range check (value between 1 and 155)
);

create index breaks_club_value_idx on alex.breaks (club_id, value desc);
create index breaks_fixture_idx on alex.breaks (fixture_id);

-- ---------------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------------
-- Group-stage results only (knockout matches never feed standings). Bye
-- fixtures have no player_b_id and are left out.

create view alex.fixture_results_v with (security_invoker = true) as
  select f.club_id,
         f.competition_id,
         f.group_id,
         f.fixture_id,
         f.player_a_id as player_id,
         f.player_b_id as opponent_id,
         f.score_a as frames_for,
         f.score_b as frames_against
    from alex.fixtures f
   where f.stage = 'group'
     and f.score_a is not null
     and f.score_b is not null
     and f.player_a_id is not null
     and f.player_b_id is not null
  union all
  select f.club_id,
         f.competition_id,
         f.group_id,
         f.fixture_id,
         f.player_b_id,
         f.player_a_id,
         f.score_b,
         f.score_a
    from alex.fixtures f
   where f.stage = 'group'
     and f.score_a is not null
     and f.score_b is not null
     and f.player_a_id is not null
     and f.player_b_id is not null;

create view alex.league_standings_v with (security_invoker = true) as
  select r.club_id,
         r.competition_id,
         r.group_id,
         r.player_id,
         count(*)::int as played,
         (count(*) filter (where r.frames_for > r.frames_against))::int as won,
         (count(*) filter (where r.frames_for < r.frames_against))::int as lost,
         (count(*) filter (where r.frames_for = r.frames_against))::int as drawn,
         coalesce(sum(r.frames_for), 0)::int as frames_for,
         coalesce(sum(r.frames_against), 0)::int as frames_against,
         (coalesce(sum(r.frames_for), 0) - coalesce(sum(r.frames_against), 0))::int as frame_diff,
         ((count(*) filter (where r.frames_for > r.frames_against)) * c.points_per_win
           + coalesce(sum(r.frames_for), 0) * c.points_per_frame)::int as points
    from alex.fixture_results_v r
    join alex.competitions c on c.competition_id = r.competition_id
   group by r.club_id, r.competition_id, r.group_id, r.player_id,
            c.points_per_win, c.points_per_frame;

create view alex.head_to_head_v with (security_invoker = true) as
  select r.club_id,
         r.competition_id,
         r.group_id,
         r.player_id,
         r.opponent_id,
         count(*)::int as played,
         (count(*) filter (where r.frames_for > r.frames_against))::int as h2h_wins,
         (count(*) filter (where r.frames_for < r.frames_against))::int as h2h_losses,
         (coalesce(sum(r.frames_for), 0) - coalesce(sum(r.frames_against), 0))::int as h2h_frame_diff,
         ((count(*) filter (where r.frames_for > r.frames_against)) * c.points_per_win
           + coalesce(sum(r.frames_for), 0) * c.points_per_frame)::int as h2h_points
    from alex.fixture_results_v r
    join alex.competitions c on c.competition_id = r.competition_id
   group by r.club_id, r.competition_id, r.group_id, r.player_id, r.opponent_id,
            c.points_per_win, c.points_per_frame;

-- ---------------------------------------------------------------------------
-- Row level security: on, with no policies (Edge Function only)
-- ---------------------------------------------------------------------------

alter table alex.clubs enable row level security;
alter table alex.players enable row level security;
alter table alex.accounts enable row level security;
alter table alex.account_clubs enable row level security;
alter table alex.invites enable row level security;
alter table alex.sessions enable row level security;
alter table alex.competitions enable row level security;
alter table alex.competition_groups enable row level security;
alter table alex.competition_players enable row level security;
alter table alex.fixtures enable row level security;
alter table alex.handicaps enable row level security;
alter table alex.breaks enable row level security;

-- ---------------------------------------------------------------------------
-- Storage buckets
-- ---------------------------------------------------------------------------
-- alex-heroes: public, so club pages can show an uploaded hero image by URL.
-- alex-result-slips: private; the function hands out short-lived signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('alex-heroes', 'alex-heroes', true, 1048576,
   array['image/jpeg', 'image/png', 'image/webp']),
  ('alex-result-slips', 'alex-result-slips', false, 2097152,
   array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
