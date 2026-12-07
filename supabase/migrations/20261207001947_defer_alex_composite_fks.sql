-- Check the composite "no action" foreign keys at commit, not mid-cascade.
--
-- Deleting a club cascades to its players and (via competitions) its
-- fixtures, and deleting a competition cascades to its groups and fixtures.
-- Postgres checks an immediate "no action" key as soon as the cascade deletes
-- the referenced row, before the sibling cascade has removed the referencing
-- rows, so the delete failed. Deferred keys are checked once, at commit.

alter table alex.fixtures
  alter constraint fixtures_player_a_fk deferrable initially deferred;
alter table alex.fixtures
  alter constraint fixtures_player_b_fk deferrable initially deferred;
alter table alex.fixtures
  alter constraint fixtures_group_fk deferrable initially deferred;
alter table alex.competition_players
  alter constraint competition_players_group_fk deferrable initially deferred;
alter table alex.account_clubs
  alter constraint account_clubs_player_fk deferrable initially deferred;
