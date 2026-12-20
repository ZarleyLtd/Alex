-- Blackball leaves the game types (feedback-2026-12-19 item 8): it is the English name for 8-ball.
-- Rows using it become 8-ball pool, then the checks drop it. Schema alex only.

update alex.competitions set game_type = 'pool-8', updated_at = now() where game_type = 'blackball';
update alex.clubs set default_game = 'pool-8' where default_game = 'blackball';
-- Handicap history is unique per player, game and date: where an 8-ball entry already has that
-- date, keep it and drop the Blackball one.
delete from alex.handicaps b
 where b.game_type = 'blackball'
   and exists (select 1 from alex.handicaps p
                where p.game_type = 'pool-8' and p.player_id = b.player_id and p.effective_date = b.effective_date);
update alex.handicaps set game_type = 'pool-8' where game_type = 'blackball';

alter table alex.clubs drop constraint clubs_default_game_check;
alter table alex.clubs add constraint clubs_default_game_check
  check (default_game in ('snooker', 'pool-8', 'pool-9', 'pool-10'));
alter table alex.competitions drop constraint competitions_game_check;
alter table alex.competitions add constraint competitions_game_check
  check (game_type in ('snooker', 'pool-8', 'pool-9', 'pool-10'));
alter table alex.handicaps drop constraint handicaps_game_type_check;
alter table alex.handicaps add constraint handicaps_game_type_check
  check (game_type in ('snooker', 'pool-8', 'pool-9', 'pool-10'));
