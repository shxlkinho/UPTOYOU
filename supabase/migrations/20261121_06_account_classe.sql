-- =====================================================================
-- UpToYou · Migrazione 06 · Account classe (alunni sotto i 14 anni)
-- ---------------------------------------------------------------------
-- Come funziona:
--   • Un docente (account adulto) crea una classe: nome, numero di alunni.
--     Riceve un CODICE CLASSE casuale di 6 caratteri.
--   • La classe è chiusa finché il docente non la APRE (per N minuti).
--   • A classe aperta, ogni alunno entra con codice + il proprio numero
--     (ordine alfabetico del registro). Nessuna email, nessuna password,
--     nessun nome: UpToYou conosce solo "Utente 7 della classe X".
--   • L'alunno usa una sessione anonima di Supabase Auth; il risultato del
--     test resta sul posto numerato, anche se l'alunno rientra da un altro
--     dispositivo.
--   • Le sessioni anonime NON possono scrivere recensioni, risposte,
--     foto, segnalazioni o richieste di verifica.
-- Richiede: migrazioni 01–05 e "Allow anonymous sign-ins" attivo in
-- Authentication → Sign In / Providers.
-- =====================================================================

begin;

-- 1. Sessione anonima? (letta dal token JWT di Supabase) --------------------
create or replace function public.is_anon_session()
returns boolean language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;
grant execute on function public.is_anon_session() to anon, authenticated;

-- 2. I nuovi utenti anonimi non passano dal controllo età e non hanno profilo
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_year smallint;
  v_min_age constant int := 14;
  v_name text;
begin
  if coalesce(new.is_anonymous, false) then
    return new;   -- account classe: nessun dato personale, nessun profilo
  end if;

  begin
    v_year := nullif(new.raw_user_meta_data->>'birth_year','')::smallint;
  exception when others then v_year := null;
  end;

  if v_year is null
     or v_year > extract(year from now())::int - v_min_age
     or v_year < 1900 then
    raise exception 'UTY_MIN_AGE: per registrarsi servono almeno % anni', v_min_age
      using errcode = 'check_violation';
  end if;

  v_name := left(btrim(coalesce(new.raw_user_meta_data->>'display_name', '')), 30);
  if char_length(v_name) < 2 then v_name := null; end if;

  insert into public.profiles (id, display_name, birth_year, percorso_studi)
  values (new.id, v_name, v_year, left(new.raw_user_meta_data->>'percorso_studi', 80))
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 3. Le sessioni anonime non scrivono contenuti pubblici ---------------------
do $$
declare t text;
begin
  foreach t in array array['school_reviews','school_responses','school_members',
                           'school_photos_problems','school_photos_official']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists no_anon_session_insert on public.%I', t);
      execute format('create policy no_anon_session_insert on public.%I as restrictive for insert to authenticated with check (not public.is_anon_session())', t);
    end if;
  end loop;
end $$;
drop policy if exists no_anon_session_upload on storage.objects;
create policy no_anon_session_upload on storage.objects as restrictive for insert to authenticated
  with check (not public.is_anon_session());

-- segnalazioni: le sessioni anonime si creano facilmente, non devono poter
-- nascondere contenuti a forza di segnalazioni
create or replace function public.report_content(p_type text, p_id text, p_reason text, p_details text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_count int; v_threshold int := public._uty_setting('report_hide_threshold','3')::int;
begin
  if auth.uid() is null then raise exception 'UTY_AUTH: accedi per segnalare'; end if;
  if public.is_anon_session() then raise exception 'UTY_AUTH: serve un account personale per segnalare'; end if;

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

-- 4. Tabelle -----------------------------------------------------------------
create table if not exists public.class_groups (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  school_name text check (school_name is null or char_length(school_name) <= 120),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  size smallint not null check (size between 1 and 40),
  open_until timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists class_groups_teacher on public.class_groups (teacher_id);

create table if not exists public.class_seats (
  class_id uuid not null references public.class_groups(id) on delete cascade,
  seat_no smallint not null check (seat_no between 1 and 40),
  user_id uuid references auth.users(id) on delete set null,
  top_3_schools text[] check (top_3_schools is null or cardinality(top_3_schools) <= 3),
  test_description text check (test_description is null or char_length(test_description) <= 300),
  last_login timestamptz,
  result_at timestamptz,
  primary key (class_id, seat_no)
);
create unique index if not exists class_seats_one_per_user on public.class_seats (user_id) where user_id is not null;

alter table public.class_groups enable row level security;
alter table public.class_seats  enable row level security;
revoke all on public.class_groups, public.class_seats from anon, authenticated;
-- nessuna policy: si accede solo dalle funzioni qui sotto
drop policy if exists class_groups_staff_read on public.class_groups;
create policy class_groups_staff_read on public.class_groups for select to authenticated using (public.is_admin());

-- 5. Funzioni per il docente -------------------------------------------------
create or replace function public._uty_class_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   -- niente I, O, 0, 1
  b bytea; c text; i int;
begin
  loop
    b := uuid_send(gen_random_uuid());
    c := '';
    for i in 0..5 loop
      c := c || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.class_groups where code = c);
  end loop;
  return c;
end $$;
revoke execute on function public._uty_class_code() from public, anon, authenticated;

create or replace function public._uty_is_teacher()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and not public.is_anon_session() and (
    public.is_admin() or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.birth_year is not null
        and p.birth_year <= extract(year from now())::int - 18));
$$;
revoke execute on function public._uty_is_teacher() from public, anon;
grant execute on function public._uty_is_teacher() to authenticated;

create or replace function public.create_class(p_name text, p_size int, p_school text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_code text;
begin
  if not public._uty_is_teacher() then
    raise exception 'UTY_TEACHER: per creare una classe serve un account adulto (anno di nascita nelle impostazioni)';
  end if;
  if p_size is null or p_size < 1 or p_size > 40 then raise exception 'UTY_CLASS: da 1 a 40 alunni'; end if;
  if (select count(*) from public.class_groups where teacher_id = auth.uid()) >= 15 then
    raise exception 'UTY_CLASS: massimo 15 classi per docente';
  end if;
  v_code := public._uty_class_code();
  insert into public.class_groups (teacher_id, name, school_name, code, size)
  values (auth.uid(), left(btrim(p_name), 60), nullif(left(btrim(coalesce(p_school, '')), 120), ''), v_code, p_size)
  returning id into v_id;
  insert into public.class_seats (class_id, seat_no) select v_id, g from generate_series(1, p_size) g;
  return json_build_object('id', v_id, 'code', v_code);
end $$;

create or replace function public.set_class_open(p_class uuid, p_minutes int)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_until timestamptz;
begin
  if p_minutes is null or p_minutes < 0 or p_minutes > 600 then raise exception 'UTY_CLASS: da 0 a 600 minuti'; end if;
  update public.class_groups
     set open_until = case when p_minutes = 0 then null else now() + make_interval(mins => p_minutes) end
   where id = p_class and teacher_id = auth.uid() and not public.is_anon_session()
  returning open_until into v_until;
  if not found then raise exception 'UTY_CLASS: classe non trovata'; end if;
  return v_until;
end $$;

create or replace function public.my_classes()
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object(
           'id', g.id, 'name', g.name, 'school_name', g.school_name, 'code', g.code, 'size', g.size,
           'open_until', case when g.open_until > now() then g.open_until end,
           'created_at', g.created_at,
           'seats', (select json_agg(json_build_object(
                        'seat_no', s.seat_no, 'joined', s.user_id is not null,
                        'top_3_schools', s.top_3_schools, 'result_at', s.result_at) order by s.seat_no)
                     from public.class_seats s where s.class_id = g.id)
         ) order by g.created_at desc), '[]'::json)
  from public.class_groups g
  where g.teacher_id = auth.uid() and not public.is_anon_session();
$$;

create or replace function public.delete_class(p_class uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.class_groups where id = p_class and teacher_id = auth.uid() and not public.is_anon_session();
  if not found then raise exception 'UTY_CLASS: classe non trovata'; end if;
end $$;

-- 6. Funzioni per l'alunno ---------------------------------------------------
create or replace function public.join_class(p_code text, p_seat int)
returns json language plpgsql security definer set search_path = '' as $$
declare g record;
begin
  if auth.uid() is null or not public.is_anon_session() then
    raise exception 'UTY_CLASS_SESSION: per entrare con la classe esci prima dal tuo account personale';
  end if;
  select * into g from public.class_groups where code = upper(btrim(p_code));
  if g.id is null or g.open_until is null or g.open_until <= now() or p_seat is null or p_seat < 1 or p_seat > g.size then
    raise exception 'UTY_CLASS_JOIN: codice o numero non validi, oppure la classe non è aperta';
  end if;
  update public.class_seats set user_id = null where user_id = auth.uid();
  update public.class_seats set user_id = auth.uid(), last_login = now()
   where class_id = g.id and seat_no = p_seat;
  return json_build_object('class_name', g.name, 'seat_no', p_seat);
end $$;

create or replace function public.my_class_seat()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('class_name', g.name, 'school_name', g.school_name, 'seat_no', s.seat_no,
                           'top_3_schools', s.top_3_schools, 'test_description', s.test_description, 'result_at', s.result_at)
  from public.class_seats s join public.class_groups g on g.id = s.class_id
  where s.user_id = auth.uid() and auth.uid() is not null;
$$;

create or replace function public.save_class_result(p_names text[], p_description text)
returns int language plpgsql security definer set search_path = '' as $$
declare v_seat int;
begin
  if auth.uid() is null then raise exception 'UTY_AUTH'; end if;
  if p_names is null or cardinality(p_names) > 3 or exists (select 1 from unnest(p_names) n where char_length(n) > 80) then
    raise exception 'UTY_CLASS: risultato non valido';
  end if;
  update public.class_seats
     set top_3_schools = p_names, test_description = left(p_description, 300), result_at = now()
   where user_id = auth.uid()
  returning seat_no into v_seat;
  return v_seat;   -- null se la sessione non è collegata a un posto
end $$;

-- permessi: solo utenti con sessione (anche anonima)
revoke all on function public.create_class(text, int, text), public.set_class_open(uuid, int), public.my_classes(),
                       public.delete_class(uuid), public.join_class(text, int), public.my_class_seat(),
                       public.save_class_result(text[], text) from public, anon;
grant execute on function public.create_class(text, int, text), public.set_class_open(uuid, int), public.my_classes(),
                          public.delete_class(uuid), public.join_class(text, int), public.my_class_seat(),
                          public.save_class_result(text[], text) to authenticated;

commit;
