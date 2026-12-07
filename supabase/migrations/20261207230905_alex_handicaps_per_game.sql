-- Handicaps per game type, with an optional reason and who set them.
alter table alex.handicaps
  add column game_type text,
  add column reason text,
  add column set_by text;

update alex.handicaps h
   set game_type = c.default_game
  from alex.clubs c
 where c.club_id = h.club_id;

alter table alex.handicaps
  alter column game_type set not null,
  add constraint handicaps_game_type_check
    check (game_type in ('snooker', 'pool-8', 'pool-9', 'pool-10', 'blackball')),
  add constraint handicaps_reason_length check (reason is null or char_length(reason) <= 300),
  drop constraint handicaps_player_date_unique,
  add constraint handicaps_player_game_date_unique unique (player_id, game_type, effective_date);

drop index if exists alex.handicaps_club_idx;
create index handicaps_club_idx on alex.handicaps (club_id, game_type, player_id, effective_date desc);
