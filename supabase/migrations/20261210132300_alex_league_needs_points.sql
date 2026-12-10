-- A league must award points for a win or for each frame (rack) won; 0 and 0 would leave
-- every player on 0 points. Knockouts don't use league points, so they are not checked.
alter table alex.competitions
  add constraint competitions_league_points_check
  check (competition_type <> 'league' or points_per_win > 0 or points_per_frame > 0);
