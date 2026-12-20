-- Payment methods per competition (feedback-2026-12-19 item 7). Entry fees offer Cash, the
-- competition's methods and Other; a fee's method is kept as text ('cash', 'other', a name from
-- the list, or one of the earlier codes bank_transfer, card, online). Schema alex only.

alter table alex.competitions
  add column payment_methods text[] not null default '{}',
  add constraint competitions_payment_methods_check check (cardinality(payment_methods) <= 10);

alter table alex.entry_fees drop constraint entry_fees_method_check;
alter table alex.entry_fees add constraint entry_fees_method_check
  check (method is null or char_length(method) between 1 and 30);
