-- Rules: the club can keep the rules it replaced, shown on the Rules page as Previous rules.
-- Top Breaks: a club-wide minimum break for the list (0 lists every break).
alter table alex.clubs
  add column previous_rules text null,
  add column previous_rules_until date null,
  add column min_top_break smallint not null default 0,
  add constraint clubs_min_top_break_check check (min_top_break between 0 and 147);

comment on column alex.clubs.previous_rules is
  'The rules the club replaced, kept when a club admin ticks "Keep the current rules as Previous rules".';
comment on column alex.clubs.previous_rules_until is
  'The day the previous rules were replaced.';
comment on column alex.clubs.min_top_break is
  'Top Breaks lists only breaks of at least this value; 0 lists every break. Breaks are recorded either way.';
