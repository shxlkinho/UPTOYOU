-- =====================================================================
-- UpToYou · Migrazione 02 · Recensioni guidate, moderazione, segnalazioni,
--                          diritto di risposta, scuole verificate
-- ---------------------------------------------------------------------
-- Principi:
--   • Ogni recensione nasce "pending": la decide il SERVER, non il browser.
--   • Pubblica solo chi ha email confermata, almeno 14 anni e un account
--     creato da più di 24 ore; una recensione per scuola per utente.
--   • Le scuole (anche se paganti/verificate) NON possono modificare,
--     nascondere o cancellare recensioni: possono solo RISPONDERE.
--   • Solo i moderatori cambiano lo stato, e ogni azione resta nel log.
--   • Le segnalazioni passano da una funzione server: 1 per utente per
--     contenuto; oltre la soglia il contenuto torna in revisione.
--   • Il pubblico legge solo la vista public_school_reviews (niente id
--     autore, niente testo in attesa di moderazione).
-- Richiede: migrazione 01.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Impostazioni modificabili
-- ---------------------------------------------------------------------
create table if not exists public.uty_settings (
  key text primary key,
  value text not null
);
insert into public.uty_settings(key, value) values
  ('review_min_account_age_hours', '24'),
  ('review_max_per_day',          '3'),
  ('report_hide_threshold',       '3'),
  ('auto_approve_clean_reviews',  'false')   -- metti 'true' per pubblicare subito le recensioni senza segnali sospetti
on conflict (key) do nothing;
alter table public.uty_settings enable row level security;
select public._uty_drop_policies('public.uty_settings');
create policy uty_settings_admin on public.uty_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.uty_settings from anon;

create or replace function public._uty_setting(p_key text, p_default text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.uty_settings where key = p_key), p_default);
$$;

-- ---------------------------------------------------------------------
-- 1. Moderazione automatica: restituisce i "segnali" trovati nel testo.
--    Non decide da sola la pubblicazione (salvo auto_approve), segnala
--    al moderatore cosa guardare.
-- ---------------------------------------------------------------------
create or replace function public.uty_moderation_flags(p_text text)
returns text[] language plpgsql immutable set search_path = '' as $$
declare
  f text[] := '{}';
  t text := coalesce(p_text, '');
  l text := lower(coalesce(p_text, ''));
begin
  if t = '' then return f; end if;
  -- docente/persona identificabile: "prof. Rossi", "la professoressa Bianchi", "maestra Anna"
  if t ~ '(^|[^[:alpha:]])([Pp]rof(essor(e|essa)?)?|[Dd]ocente|[Mm]aestr[ao]|[Ii]nsegnante|[Pp]reside|[Dd]irigente|[Bb]idell[ao]|[Cc]ollaborator[ea])\.?[[:space:]]+[[:upper:]][[:lower:]]+'
    then f := array_append(f, 'persona_identificabile'); end if;
  -- dati di contatto
  if t ~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}' then f := array_append(f, 'email'); end if;
  if t ~ '(\+?39)?[[:space:].-]?3[0-9]{2}[[:space:].-]?[0-9]{6,7}' or t ~ '[0-9]{3}[[:space:].-]?[0-9]{3}[[:space:].-]?[0-9]{4}'
    then f := array_append(f, 'telefono'); end if;
  if l ~ '(https?://|www\.)' then f := array_append(f, 'link'); end if;
  if l ~ '@[a-z0-9_.]{3,}' then f := array_append(f, 'handle_social'); end if;
  -- linguaggio offensivo / discriminatorio (lista base, estendibile)
  if l ~ '(^|[^[:alpha:]])(negr[oaie]|froci[oa]?|ricchion[ei]|mongoloid[ei]|handicappat[oaie]|spastic[oaie]|coglion[eia]|zoccol[ae]|stronz[oaie]|puttan[ae]|troi[ae]|merd[ae]|bastard[oaie]|mignott[ae]|baldracc[ae]|cornut[oaie]|vaffanculo|cazz[oi]|fig[ae]|minchi[ae]|cretin[oaie]|deficient[ei]|idiot[ae]|imbecill[ei]|rincoglionit[oaie]|sfigat[oaie])([^[:alpha:]]|$)'
    then f := array_append(f, 'linguaggio_offensivo'); end if;
  -- accuse penali / affermazioni gravi (alto rischio diffamazione)
  if l ~ '(ruba|ladr[oi]|drog|spaccia|molest|abus|picchia|denunci|corrott|mafios|pedofil|stupr)'
    then f := array_append(f, 'accusa_grave'); end if;
  if t ~ '[[:upper:]]{25,}' then f := array_append(f, 'maiuscolo'); end if;
  return f;
end $$;

-- ---------------------------------------------------------------------
-- 2. Scuole verificate (referenti approvati da un moderatore)
-- ---------------------------------------------------------------------
do $$
declare v_type text;
begin
  select format_type(a.atttypid, a.atttypmod) into v_type
  from pg_attribute a where a.attrelid = 'public.schools'::regclass and a.attname = 'id';
  if v_type is null then raise exception 'La tabella public.schools deve avere una colonna id'; end if;

  execute format($f$
    create table if not exists public.school_members (
      id uuid primary key default gen_random_uuid(),
      school_id %1$s not null references public.schools(id) on delete cascade,
      user_id uuid not null references auth.users(id) on delete cascade,
      role_title text not null check (char_length(role_title) between 3 and 80),
      contact_email text not null check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
      note text check (note is null or char_length(note) <= 500),
      status text not null default 'pending' check (status in ('pending','approved','rejected','revoked')),
      reviewed_by uuid references auth.users(id) on delete set null,
      reviewed_at timestamptz,
      created_at timestamptz not null default now(),
      unique (school_id, user_id)
    )$f$, v_type);

  execute format($f$
    create table if not exists public.school_reviews (
      id uuid primary key default gen_random_uuid(),
      school_id %1$s not null references public.schools(id) on delete cascade,
      author_id uuid references auth.users(id) on delete cascade,
      relation text not null check (relation in ('studente','ex_studente','genitore')),
      school_year_from smallint check (school_year_from between 1990 and 2100),
      school_year_to   smallint check (school_year_to   between 1990 and 2100),
      indirizzo text check (indirizzo is null or char_length(indirizzo) <= 80),
      r_didattica      smallint check (r_didattica      between 1 and 5),
      r_strutture      smallint check (r_strutture      between 1 and 5),
      r_organizzazione smallint check (r_organizzazione between 1 and 5),
      r_clima          smallint check (r_clima          between 1 and 5),
      r_orientamento   smallint check (r_orientamento   between 1 and 5),
      pro      text check (pro      is null or char_length(pro)      between 20 and 600),
      contro   text check (contro   is null or char_length(contro)   between 20 and 600),
      consiglio text check (consiglio is null or char_length(consiglio) <= 300),
      consigliata boolean,
      declaration_accepted boolean not null default false,
      status text not null default 'pending' check (status in ('pending','approved','rejected','hidden')),
      moderation_flags text[] not null default '{}',
      moderation_note text,
      report_count int not null default 0,
      is_legacy boolean not null default false,
      legacy_rating smallint check (legacy_rating between 1 and 5),
      legacy_text text,
      legacy_id text unique,
      created_at timestamptz not null default now(),
      moderated_at timestamptz,
      constraint school_reviews_years_chk check (school_year_to is null or school_year_from is null or school_year_to >= school_year_from),
      constraint school_reviews_new_complete check (
        is_legacy or (r_didattica is not null and r_strutture is not null and r_organizzazione is not null
                      and r_clima is not null and r_orientamento is not null
                      and pro is not null and contro is not null and declaration_accepted and author_id is not null))
    )$f$, v_type);
end $$;

create unique index if not exists school_reviews_one_per_author on public.school_reviews (school_id, author_id) where author_id is not null;
create index if not exists school_reviews_school_status on public.school_reviews (school_id, status, created_at desc);

create or replace function public.is_school_member(p_school text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.school_members m
                 where m.user_id = auth.uid() and m.status = 'approved' and m.school_id::text = p_school);
$$;

create or replace function public.is_school_verified(p_school text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.school_members m where m.status = 'approved' and m.school_id::text = p_school);
$$;
grant execute on function public.is_school_verified(text) to anon, authenticated;

-- Risposte delle scuole (diritto di replica): una per recensione
create table if not exists public.school_responses (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null unique references public.school_reviews(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(body) between 10 and 1000),
  status text not null default 'approved' check (status in ('pending','approved','rejected','hidden')),
  moderation_flags text[] not null default '{}',
  report_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Segnalazioni: una per utente per contenuto (vincolo nel database)
create table if not exists public.content_reports (
  id bigint generated always as identity primary key,
  content_type text not null check (content_type in ('review','response','photo')),
  content_id text not null,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('offensivo','persona_identificabile','dati_personali','falso_o_spam','foto_di_persone','altro')),
  details text check (details is null or char_length(details) <= 300),
  created_at timestamptz not null default now(),
  unique (content_type, content_id, reporter_id)
);

-- Registro di ogni decisione di moderazione (trasparenza / contestazioni)
create table if not exists public.moderation_log (
  id bigint generated always as identity primary key,
  content_type text not null,
  content_id text not null,
  moderator_id uuid references auth.users(id) on delete set null,
  old_status text,
  new_status text not null,
  reason text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. Trigger: le regole si applicano anche se qualcuno chiama l'API a mano
-- ---------------------------------------------------------------------
create or replace function public._uty_review_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_user record;
  v_birth smallint;
  v_count int;
  v_text text;
begin
  -- inserimenti "legacy" consentiti solo durante questa migrazione (ruolo postgres)
  if new.is_legacy then
    if auth.uid() is not null then raise exception 'operazione non consentita'; end if;
    return new;
  end if;

  if auth.uid() is null then raise exception 'UTY_AUTH: accedi per recensire'; end if;
  new.author_id := auth.uid();

  select u.email_confirmed_at, u.created_at into v_user from auth.users u where u.id = auth.uid();
  if v_user.email_confirmed_at is null then raise exception 'UTY_EMAIL: conferma prima la tua email'; end if;
  if v_user.created_at > now() - make_interval(hours => public._uty_setting('review_min_account_age_hours','24')::int) then
    raise exception 'UTY_ACCOUNT_AGE: potrai recensire dopo % ore dalla registrazione', public._uty_setting('review_min_account_age_hours','24');
  end if;

  select p.birth_year into v_birth from public.profiles p where p.id = auth.uid();
  if v_birth is null or v_birth > extract(year from now())::int - 14 then
    raise exception 'UTY_AGE: per recensire servono almeno 14 anni (aggiorna l''anno di nascita nelle impostazioni)';
  end if;

  select count(*) into v_count from public.school_reviews r
  where r.author_id = auth.uid() and r.created_at > now() - interval '1 day';
  if v_count >= public._uty_setting('review_max_per_day','3')::int then
    raise exception 'UTY_RATE: hai raggiunto il limite di recensioni per oggi';
  end if;

  -- Valori che il client NON può decidere
  new.status := 'pending';
  new.report_count := 0;
  new.moderation_note := null;
  new.moderated_at := null;
  new.created_at := now();
  new.pro := nullif(btrim(new.pro), '');
  new.contro := nullif(btrim(new.contro), '');
  new.consiglio := nullif(btrim(new.consiglio), '');

  v_text := concat_ws(' ', new.pro, new.contro, new.consiglio, new.indirizzo);
  new.moderation_flags := public.uty_moderation_flags(v_text);

  if public._uty_setting('auto_approve_clean_reviews','false') = 'true' and cardinality(new.moderation_flags) = 0 then
    new.status := 'approved';
    new.moderated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists school_reviews_before_insert on public.school_reviews;
create trigger school_reviews_before_insert before insert on public.school_reviews
  for each row execute function public._uty_review_before_insert();

-- Nessuno modifica una recensione dal client: lo stato cambia solo via moderate_content()
create or replace function public._uty_block_direct_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_setting('uty.moderating', true) is distinct from 'on' and auth.uid() is not null then
    raise exception 'modifica non consentita';
  end if;
  return new;
end $$;
drop trigger if exists school_reviews_block_update on public.school_reviews;
create trigger school_reviews_block_update before update on public.school_reviews
  for each row execute function public._uty_block_direct_update();

-- Risposte: solo referenti verificati della scuola della recensione
create or replace function public._uty_response_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_school text; v_status text;
begin
  if current_setting('uty.moderating', true) = 'on' then return new; end if;
  if auth.uid() is null then raise exception 'non autenticato'; end if;
  select r.school_id::text, r.status into v_school, v_status from public.school_reviews r where r.id = new.review_id;
  if v_school is null or v_status <> 'approved' then raise exception 'recensione non disponibile'; end if;
  if not public.is_school_member(v_school) then raise exception 'UTY_SCHOOL: solo i referenti verificati della scuola possono rispondere'; end if;
  if tg_op = 'UPDATE' and old.author_id is distinct from auth.uid() and not public.is_school_member(v_school) then
    raise exception 'non consentito';
  end if;
  new.author_id := auth.uid();
  new.body := btrim(new.body);
  new.moderation_flags := public.uty_moderation_flags(new.body);
  new.status := case when cardinality(new.moderation_flags) = 0 then 'approved' else 'pending' end;
  new.report_count := coalesce(case when tg_op = 'UPDATE' then old.report_count end, 0);
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists school_responses_before_write on public.school_responses;
create trigger school_responses_before_write before insert or update on public.school_responses
  for each row execute function public._uty_response_before_write();

-- Richieste di verifica scuola: nascono sempre "pending"
create or replace function public._uty_member_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('uty.moderating', true) = 'on' then return new; end if;
  new.user_id := auth.uid();
  new.status := 'pending';
  new.reviewed_by := null;
  new.reviewed_at := null;
  return new;
end $$;
drop trigger if exists school_members_before_insert on public.school_members;
create trigger school_members_before_insert before insert on public.school_members
  for each row execute function public._uty_member_before_insert();

-- ---------------------------------------------------------------------
-- 4. RPC: segnalazione (sostituisce l'incremento lato client)
-- ---------------------------------------------------------------------
create or replace function public.report_content(p_type text, p_id text, p_reason text, p_details text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_count int; v_threshold int := public._uty_setting('report_hide_threshold','3')::int;
begin
  if auth.uid() is null then raise exception 'UTY_AUTH: accedi per segnalare'; end if;

  insert into public.content_reports(content_type, content_id, reporter_id, reason, details)
  values (p_type, p_id, auth.uid(), p_reason, nullif(left(btrim(p_details), 300), ''))
  on conflict (content_type, content_id, reporter_id) do nothing;
  if not found then return json_build_object('ok', true, 'already_reported', true); end if;

  select count(*) into v_count from public.content_reports where content_type = p_type and content_id = p_id;

  perform set_config('uty.moderating', 'on', true);
  if p_type = 'review' then
    update public.school_reviews set report_count = v_count,
      status = case when v_count >= v_threshold and status = 'approved' then 'hidden' else status end
    where id::text = p_id;
  elsif p_type = 'response' then
    update public.school_responses set report_count = v_count,
      status = case when v_count >= v_threshold and status = 'approved' then 'hidden' else status end
    where id::text = p_id;
  elsif p_type = 'photo' then
    if to_regclass('public.school_photos_problems') is not null then
      execute 'update public.school_photos_problems set reports = $1,
                 status = case when $1 >= $2 and status = ''approved'' then ''hidden'' else status end
               where id::text = $3' using v_count, v_threshold, p_id;
    end if;
  end if;
  perform set_config('uty.moderating', 'off', true);
  return json_build_object('ok', true, 'already_reported', false);
end $$;
revoke all on function public.report_content(text, text, text, text) from public, anon;
grant execute on function public.report_content(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. RPC: moderazione (solo moderatori, con registro)
--    Un moderatore che è anche referente di quella scuola non può
--    moderarne i contenuti (conflitto di interessi).
-- ---------------------------------------------------------------------
create or replace function public.moderate_content(p_type text, p_id text, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old text; v_school text;
begin
  if not public.is_moderator() then raise exception 'solo i moderatori'; end if;
  if p_status not in ('approved','rejected','hidden','pending','revoked') then raise exception 'stato non valido'; end if;
  perform set_config('uty.moderating', 'on', true);

  if p_type = 'review' then
    select status, school_id::text into v_old, v_school from public.school_reviews where id::text = p_id;
    if public.is_school_member(v_school) then raise exception 'conflitto di interessi: sei referente di questa scuola'; end if;
    update public.school_reviews set status = p_status, moderation_note = p_reason, moderated_at = now() where id::text = p_id;
  elsif p_type = 'response' then
    select status into v_old from public.school_responses where id::text = p_id;
    update public.school_responses set status = p_status where id::text = p_id;
  elsif p_type = 'photo' then
    execute 'select status from public.school_photos_problems where id::text = $1' into v_old using p_id;
    execute 'update public.school_photos_problems set status = $1 where id::text = $2' using p_status, p_id;
  elsif p_type = 'official_photo' then
    execute 'select status from public.school_photos_official where id::text = $1' into v_old using p_id;
    execute 'update public.school_photos_official set status = $1 where id::text = $2' using p_status, p_id;
  elsif p_type = 'member' then
    select status into v_old from public.school_members where id::text = p_id;
    update public.school_members set status = p_status, reviewed_by = auth.uid(), reviewed_at = now() where id::text = p_id;
  else
    raise exception 'tipo non valido';
  end if;

  if v_old is null then raise exception 'contenuto non trovato'; end if;
  insert into public.moderation_log(content_type, content_id, moderator_id, old_status, new_status, reason)
  values (p_type, p_id, auth.uid(), v_old, p_status, p_reason);
  perform set_config('uty.moderating', 'off', true);
end $$;
revoke all on function public.moderate_content(text, text, text, text) from public, anon;
grant execute on function public.moderate_content(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. RLS
-- ---------------------------------------------------------------------
alter table public.school_reviews   enable row level security;
alter table public.school_responses enable row level security;
alter table public.school_members   enable row level security;
alter table public.content_reports  enable row level security;
alter table public.moderation_log   enable row level security;
select public._uty_drop_policies('public.school_reviews');
select public._uty_drop_policies('public.school_responses');
select public._uty_drop_policies('public.school_members');
select public._uty_drop_policies('public.content_reports');
select public._uty_drop_policies('public.moderation_log');

-- Recensioni: l'autore vede le proprie (anche in attesa), i moderatori tutto.
-- Il pubblico legge dalla vista public_school_reviews.
create policy reviews_select_own_or_mod on public.school_reviews for select to authenticated
  using (author_id = auth.uid() or public.is_moderator());
create policy reviews_insert_self on public.school_reviews for insert to authenticated
  with check (author_id = auth.uid() and is_legacy = false);
-- L'autore può ritirare (cancellare) la propria recensione. Le scuole no.
create policy reviews_delete_own on public.school_reviews for delete to authenticated
  using (author_id = auth.uid());
revoke update, truncate on public.school_reviews from anon, authenticated;
revoke all on public.school_reviews from anon;
grant select, insert, delete on public.school_reviews to authenticated;

create policy responses_select on public.school_responses for select to anon, authenticated
  using (status = 'approved' or author_id = auth.uid() or public.is_moderator());
create policy responses_insert on public.school_responses for insert to authenticated with check (true);  -- regole nel trigger
create policy responses_update on public.school_responses for update to authenticated
  using (author_id = auth.uid()) with check (true);
revoke delete, truncate on public.school_responses from anon, authenticated;
revoke insert, update on public.school_responses from anon;

create policy members_select on public.school_members for select to authenticated
  using (user_id = auth.uid() or public.is_moderator());
create policy members_insert on public.school_members for insert to authenticated
  with check (user_id = auth.uid());
revoke update, delete, truncate on public.school_members from anon, authenticated;
revoke all on public.school_members from anon;

create policy reports_select_mod on public.content_reports for select to authenticated using (public.is_moderator());
revoke insert, update, delete, truncate on public.content_reports from anon, authenticated;  -- solo via report_content()

create policy modlog_select_mod on public.moderation_log for select to authenticated using (public.is_moderator());
revoke insert, update, delete, truncate on public.moderation_log from anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Vista pubblica (gira con i permessi del proprietario: mostra solo
--    righe approvate e solo colonne non identificative)
-- ---------------------------------------------------------------------
create or replace view public.public_school_reviews as
select r.id, r.school_id::text as school_id, r.relation, r.school_year_from, r.school_year_to, r.indirizzo,
       r.r_didattica, r.r_strutture, r.r_organizzazione, r.r_clima, r.r_orientamento,
       case when r.is_legacy then r.legacy_rating::numeric
            else round((r.r_didattica + r.r_strutture + r.r_organizzazione + r.r_clima + r.r_orientamento) / 5.0, 1) end as voto,
       r.pro, r.contro, r.consiglio, r.consigliata, r.is_legacy, r.legacy_text,
       r.created_at,
       resp.body as risposta_scuola, resp.updated_at as risposta_data
from public.school_reviews r
left join public.school_responses resp on resp.review_id = r.id and resp.status = 'approved'
where r.status = 'approved';
grant select on public.public_school_reviews to anon, authenticated;

create or replace view public.public_school_rating as
select school_id, count(*)::int as n_recensioni, round(avg(voto), 1) as media,
       round(avg(r_didattica), 1) as didattica, round(avg(r_strutture), 1) as strutture,
       round(avg(r_organizzazione), 1) as organizzazione, round(avg(r_clima), 1) as clima,
       round(avg(r_orientamento), 1) as orientamento,
       round(100.0 * avg(case when consigliata then 1 when consigliata = false then 0 end))::int as perc_consigliata
from public.public_school_reviews group by school_id;
grant select on public.public_school_rating to anon, authenticated;

-- ---------------------------------------------------------------------
-- 8. Migrazione delle vecchie recensioni (tabella "recensioni")
--    • NON vengono cancellate: entrano nel nuovo sistema come "legacy".
--    • Il nome scritto dall'utente NON viene più mostrato (dato personale,
--      spesso di minori): resta solo il ruolo dichiarato.
--    • Senza segnali → approvate (etichetta "recensione precedente, non
--      verificata"); con segnali (es. docente nominato) → in revisione.
--    • La vecchia tabella diventa di sola lettura per i moderatori.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.recensioni') is not null then
    insert into public.school_reviews (school_id, relation, is_legacy, legacy_rating, legacy_text, legacy_id,
                                       moderation_flags, status, created_at)
    select s.id,
           case when lower(coalesce(o.nome,'')) like '%genitor%' then 'genitore'
                when lower(coalesce(o.nome,'')) like '%ex%' then 'ex_studente'
                else 'studente' end,
           true,
           greatest(1, least(5, coalesce(o.stelle, 3))),
           left(o.testo, 1000),
           'recensioni:' || o.id::text,
           public.uty_moderation_flags(o.testo),
           case when cardinality(public.uty_moderation_flags(o.testo)) = 0 then 'approved' else 'pending' end,
           coalesce(o.created_at, now())
    from public.recensioni o
    join public.schools s on s.id::text = o.school_id::text   -- confronto in testo: funziona qualunque sia il tipo di recensioni.school_id
    where o.school_id is not null and o.testo is not null and btrim(o.testo) <> ''
    on conflict (legacy_id) do nothing;

    alter table public.recensioni enable row level security;
    perform public._uty_drop_policies('public.recensioni');
    create policy recensioni_legacy_mod_read on public.recensioni for select to authenticated using (public.is_moderator());
    revoke insert, update, delete, truncate on public.recensioni from anon, authenticated;
  end if;
end $$;

commit;
