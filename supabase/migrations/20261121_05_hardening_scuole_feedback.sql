-- =====================================================================
-- UpToYou · Migrazione 05
--   1. Funzioni interne (trigger, helper) non più chiamabili dall'API
--   2. search_path fisso sulle ultime due funzioni segnalate
--   3. b2b_requests: modulo "Per le scuole" (solo inserimento pubblico,
--      lettura solo moderatori/admin)
--   4. test_feedback: "Il risultato ti è sembrato giusto?" (anonimo)
--   5. Recensioni vecchie che citano docenti → di nuovo in revisione
-- Richiede: migrazioni 01–04. Si può rieseguire.
-- =====================================================================

begin;

-- 1-2 ------------------------------------------------------------------
-- I trigger scattano comunque: Postgres controlla EXECUTE solo quando il
-- trigger viene creato, non quando scatta.
revoke execute on function
  public._uty_member_before_insert(),
  public._uty_official_photo_before_insert(),
  public._uty_problem_photo_before_insert(),
  public._uty_response_before_write(),
  public._uty_review_before_insert(),
  public._uty_block_direct_update(),
  public.handle_new_user(),
  public.handle_updated_at(),
  public._uty_setting(text, text),
  public.current_role_name(),
  public._uty_drop_policies(regclass)
from public, anon, authenticated;

alter function public.handle_updated_at() set search_path = public, pg_catalog;
alter function public._uty_drop_policies(regclass) set search_path = public, pg_catalog;

-- 3 --------------------------------------------------------------------
alter table public.b2b_requests enable row level security;
drop policy if exists b2b_insert_public on public.b2b_requests;
drop policy if exists b2b_read_staff on public.b2b_requests;
create policy b2b_insert_public on public.b2b_requests for insert to anon, authenticated
  with check (
    coalesce(status, 'pending') = 'pending'
    and premium_package is null
    and char_length(company_name)  between 3 and 150
    and char_length(company_type)  between 2 and 60
    and char_length(contact_name)  between 2 and 100
    and char_length(contact_email) <= 200
    and contact_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    and char_length(address)       between 2 and 200
    and plan_type in ('profilo_verificato', 'account_classe', 'laboratorio', 'altro')
    and (additional_notes is null or char_length(additional_notes) <= 1500));
create policy b2b_read_staff on public.b2b_requests for select to authenticated
  using (public.is_admin() or public.is_moderator());
revoke all on public.b2b_requests from anon, authenticated;
grant insert (company_name, company_type, contact_name, contact_email, address, additional_notes, plan_type)
  on public.b2b_requests to anon, authenticated;
grant select on public.b2b_requests to authenticated;

-- 4 --------------------------------------------------------------------
create table if not exists public.test_feedback (
  id bigint generated always as identity primary key,
  top_school text not null check (char_length(top_school) between 2 and 80),
  accurate boolean not null,
  created_at timestamptz not null default now()
);
alter table public.test_feedback enable row level security;
drop policy if exists feedback_insert on public.test_feedback;
drop policy if exists feedback_read_staff on public.test_feedback;
create policy feedback_insert on public.test_feedback for insert to anon, authenticated with check (true);
create policy feedback_read_staff on public.test_feedback for select to authenticated
  using (public.is_admin() or public.is_moderator());
revoke all on public.test_feedback from anon, authenticated;
grant insert (top_school, accurate) on public.test_feedback to anon, authenticated;
grant select on public.test_feedback to authenticated;

-- 5 --------------------------------------------------------------------
-- Il filtro automatico riconosce "prof. Rossi" ma non "il prof di mate…":
-- le vecchie recensioni che citano docenti tornano in revisione finché un
-- moderatore non le rilegge (moderazione.html). Ogni spostamento è nel log.
with moved as (
  update public.school_reviews
     set status = 'pending',
         moderation_flags = array_append(moderation_flags, 'cita_docenti')
   where status = 'approved' and is_legacy
     and legacy_text ~* '(prof|maestr|docent|insegnant|preside)'
     and not ('cita_docenti' = any(moderation_flags))
  returning id
)
insert into public.moderation_log(content_type, content_id, moderator_id, old_status, new_status, reason)
select 'review', id::text, null, 'approved', 'pending', 'Migrazione 05: cita docenti, da rileggere'
from moved;

commit;
