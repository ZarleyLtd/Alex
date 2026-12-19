-- Renames the winners side of existing double-elimination draws from W{r}-{m} to knockout names
-- (feedback-2026-12-19 item 6): by the number of matches in the round, 2 -> SF{m}, 4 -> QF{m},
-- 8 -> L16-{m}, 16 -> L32-{m}, 32 -> L64-{m}. The round's size comes from the draw's last W round
-- (the semi-finals, 2 matches), so a deleted match doesn't change it. Rewrites round_label, every
-- wo:/lo: slot naming a renamed code, and round_best_of keys (W1 -> L16 ...). Results are untouched.
-- Schema alex only; run once with execute_sql after the pages that read the new names are live.
-- Running it again changes nothing (no W codes are left).

begin;

create temporary table de_rename on commit drop as
with w as (
  select f.competition_id, f.round_label,
         (regexp_match(f.round_label, '^W(\d+)-(\d+)$'))[1]::int as r,
         (regexp_match(f.round_label, '^W(\d+)-(\d+)$'))[2]::int as m
    from alex.fixtures f
    join alex.competitions c on c.competition_id = f.competition_id
   where c.competition_type = 'double-eliminator' and f.round_label ~ '^W\d+-\d+$'
),
top as (select competition_id, max(r) as rmax from w group by competition_id),
sized as (
  select w.*, power(2, t.rmax - w.r + 1)::int as matches
    from w join top t using (competition_id)
)
select competition_id, round_label as old_code, r, matches,
       case matches when 2 then 'SF' || m when 4 then 'QF' || m
                    else 'L' || (matches * 2) || '-' || m end as new_code
  from sized
 where matches in (2, 4, 8, 16, 32);

update alex.fixtures f set round_label = d.new_code, updated_at = now()
  from de_rename d where f.competition_id = d.competition_id and f.round_label = d.old_code;

update alex.fixtures f set slot_a = substr(f.slot_a, 1, 3) || d.new_code, updated_at = now()
  from de_rename d where f.competition_id = d.competition_id and f.slot_a in ('wo:' || d.old_code, 'lo:' || d.old_code);

update alex.fixtures f set slot_b = substr(f.slot_b, 1, 3) || d.new_code, updated_at = now()
  from de_rename d where f.competition_id = d.competition_id and f.slot_b in ('wo:' || d.old_code, 'lo:' || d.old_code);

-- round_best_of keys: W{r} -> L16 / QF / SF for the round's size.
update alex.competitions c
   set round_best_of = (
         select coalesce(jsonb_object_agg(coalesce(k.new_key, e.key), e.value), '{}'::jsonb)
           from jsonb_each(c.round_best_of) e
           left join (select distinct 'W' || r as old_key,
                             case matches when 2 then 'SF' when 4 then 'QF' else 'L' || (matches * 2) end as new_key
                        from de_rename where competition_id = c.competition_id) k on k.old_key = e.key
       ),
       updated_at = now()
 where c.competition_id in (select competition_id from de_rename)
   and c.round_best_of is not null and c.round_best_of <> '{}'::jsonb;

select d.competition_id, count(*) as renamed from de_rename d group by 1;

commit;
