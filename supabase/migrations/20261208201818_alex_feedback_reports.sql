-- Feedback reports: bugs and ideas sent from inside the app, with what the
-- reporter was looking at (page, URL, open dialogs, page text, screenshot).
-- A Claude skill reviews new reports and plans the work (docs/plans/feedback-reports.md).
--
-- Written only by the alex-api Edge Function. RLS is on with no policies, like
-- every alex table. Images live in the private bucket alex-feedback under
-- <reportId>/<n>.jpg; a report need not belong to a club.

create table alex.feedback_reports (
  id uuid primary key default gen_random_uuid(),
  club_id text null references alex.clubs(club_id) on delete set null,
  account_id uuid null references alex.accounts(id) on delete set null,
  reporter_handle text not null,
  reporter_role text not null,
  kind text not null,
  description text not null,
  page text null,
  url text null,
  app_version text null,
  context jsonb not null default '{}'::jsonb,
  page_text text null,
  image_paths text[] not null default '{}',
  status text not null default 'new',
  review_note text null,
  plan_ref text null,
  duplicate_of uuid null references alex.feedback_reports(id) on delete set null,
  reviewed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint feedback_reports_kind_check check (kind in ('bug', 'idea')),
  constraint feedback_reports_status_check
    check (status in ('new', 'planned', 'done', 'declined', 'duplicate')),
  constraint feedback_reports_role_check
    check (reporter_role in ('main-admin', 'club-admin', 'approver', 'player')),
  constraint feedback_reports_images_check check (cardinality(image_paths) <= 3)
);

comment on table alex.feedback_reports is
  'Bug and idea reports sent from the app, with captured context. Reviewed by the feedback-review skill.';
comment on column alex.feedback_reports.reporter_role is
  'The reporter''s role when they sent it: main-admin, club-admin, approver or player.';
comment on column alex.feedback_reports.context is
  'Captured details: club name, device, scroll, open dialogs, field values, page hook.';
comment on column alex.feedback_reports.review_note is
  'Written by the reviewer for the reporter, in plain language.';
comment on column alex.feedback_reports.plan_ref is
  'Where the work is planned or done: docs/plans/feedback-<date>.md#item-n, later a commit.';

create index feedback_reports_status_idx on alex.feedback_reports (status, created_at desc);
create index feedback_reports_account_idx on alex.feedback_reports (account_id, created_at desc);
create index feedback_reports_club_idx on alex.feedback_reports (club_id);
create index feedback_reports_duplicate_idx on alex.feedback_reports (duplicate_of);

alter table alex.feedback_reports enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('alex-feedback', 'alex-feedback', false, 1048576,
   array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
