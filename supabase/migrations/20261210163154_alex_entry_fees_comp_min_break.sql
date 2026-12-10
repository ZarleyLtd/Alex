-- Top Breaks: the minimum break moves from the club to each competition.
-- Entry fees: a fee per competition, the club's currency symbol, and who has paid.

alter table alex.competitions
  add column min_top_break smallint not null default 0,
  add column entry_fee_cents integer null,
  add constraint competitions_min_top_break_check check (min_top_break between 0 and 147),
  add constraint competitions_entry_fee_check check (entry_fee_cents is null or entry_fee_cents between 0 and 100000000);

comment on column alex.competitions.min_top_break is
  'Top Breaks lists only this competition''s breaks of at least this value; 0 lists every break. Breaks are recorded either way.';
comment on column alex.competitions.entry_fee_cents is
  'The entry fee in cents of the club''s currency; null when the competition has none.';

-- Carry a club-wide minimum over to the club's competitions. alex.clubs.min_top_break is no
-- longer read; dropping it is left to a later migration.
update alex.competitions c
   set min_top_break = cl.min_top_break
  from alex.clubs cl
 where cl.club_id = c.club_id and cl.min_top_break > 0;

alter table alex.clubs
  add column currency text not null default '€',
  add constraint clubs_currency_check check (char_length(currency) between 1 and 3);

comment on column alex.clubs.currency is
  'Short currency symbol shown with entry fees, for example €, £ or $.';

create table alex.entry_fees (
  club_id text not null,
  competition_id uuid not null,
  player_id uuid not null,
  paid boolean not null default false,
  amount_cents integer null check (amount_cents is null or amount_cents between 0 and 100000000),
  paid_on date null,
  method text null check (method in ('cash', 'bank_transfer', 'card', 'online', 'other')),
  paid_by_player_id uuid null,
  paid_by_name text null check (paid_by_name is null or char_length(paid_by_name) <= 80),
  note text null check (note is null or char_length(note) <= 300),
  recorded_by text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (competition_id, player_id),
  constraint entry_fees_comp_fk foreign key (club_id, competition_id)
    references alex.competitions (club_id, competition_id) on delete cascade,
  constraint entry_fees_player_fk foreign key (club_id, player_id)
    references alex.players (club_id, player_id) on delete cascade,
  constraint entry_fees_paid_by_fk foreign key (club_id, paid_by_player_id)
    references alex.players (club_id, player_id) on delete set null (paid_by_player_id),
  constraint entry_fees_paid_by_one check (paid_by_player_id is null or paid_by_name is null)
);

comment on table alex.entry_fees is
  'Whether each entrant of a competition has paid the entry fee, and how. Club admins only. A row stays when the player leaves the competition.';

create index entry_fees_club_idx on alex.entry_fees (club_id);
create index entry_fees_player_idx on alex.entry_fees (club_id, player_id);
create index entry_fees_paid_by_idx on alex.entry_fees (club_id, paid_by_player_id);

alter table alex.entry_fees enable row level security;
