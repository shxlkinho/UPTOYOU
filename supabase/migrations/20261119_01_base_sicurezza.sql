-- =====================================================================
-- UpToYou · Migrazione 01 · Base di sicurezza
-- ---------------------------------------------------------------------
-- Cosa fa:
--   1. Funzioni di supporto (ruoli, verifica scuola).
--   2. Tabella profiles con ruolo NON modificabile dall'utente.
--   3. Età minima 14 anni applicata LATO SERVER alla registrazione.
--   4. Cancellazione reale dell'account (RPC delete_my_account).
--   5. RLS "da zero" sulle tabelle esistenti: tutte le vecchie policy di
--      queste tabelle vengono eliminate e riscritte.
--
-- Esegui in ordine 01 → 02 → 03 dall'SQL Editor di Supabase.
-- Prima fai un backup (Database → Backups) o prova su un progetto di test.
-- Lo script è idempotente: puoi rieseguirlo senza danni.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Utility: elimina TUTTE le policy di una tabella (se esiste)
-- ---------------------------------------------------------------------
create or replace function public._uty_drop_policies(p_table regclass)
returns void language plpgsql as $$
declare r record;
begin
  for r in select policyname, schemaname, tablename from pg_policies
           where format('%I.%I', schemaname, tablename)::regclass = p_table loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 1. Profili
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists display_name   text;
alter table public.profiles add column if not exists birth_year     smallint;
alter table public.profiles add column if not exists percorso_studi text;
alter table public.profiles add column if not exists role           text not null default 'user';
alter table public.profiles add column if not exists top_3_schools  text[];
alter table public.profiles add column if not exists test_description text;
alter table public.profiles add column if not exists updated_at     timestamptz not null default now();

do $$ begin
  alter table public.profiles add constraint profiles_role_chk check (role in ('user','moderator','admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_display_name_chk check (display_name is null or char_length(display_name) between 2 and 30);
exception when duplicate_object then null; end $$;

-- Ruolo dell'utente corrente (security definer: legge profiles senza RLS)
create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role from public.profiles p where p.id = auth.uid()), 'anon');
$$;

create or replace function public.is_moderator()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('moderator','admin'));
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

-- ---------------------------------------------------------------------
-- 2. Nuovo utente → profilo + controllo età minima (14 anni)
--    Il front-end invia birth_year nei metadata. Se manca o l'utente ha
--    meno di 14 anni, la registrazione viene RIFIUTATA dal database.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_year smallint;
  v_min_age constant int := 14;
  v_name text;
begin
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profili per gli utenti già registrati (senza anno di nascita)
insert into public.profiles (id, display_name, percorso_studi)
select u.id,
       nullif(left(btrim(coalesce(u.raw_user_meta_data->>'display_name', u.raw_user_meta_data->>'full_name', '')), 30), ''),
       left(coalesce(u.raw_user_meta_data->>'percorso_studi', u.raw_user_meta_data->>'school_path'), 80)
from auth.users u
on conflict (id) do nothing;
update public.profiles set display_name = null where display_name is not null and char_length(display_name) < 2;

-- RLS profiles: ognuno vede e modifica solo il proprio profilo;
-- la colonna "role" e "birth_year" NON sono modificabili dall'utente.
alter table public.profiles enable row level security;
select public._uty_drop_policies('public.profiles');
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_moderator());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke all on public.profiles from anon;
revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, percorso_studi, top_3_schools, test_description, updated_at) on public.profiles to authenticated;


-- Utenti registrati prima del 19/11/2026: possono indicare UNA volta
-- l'anno di nascita (serve per recensire). Sotto i 14 anni viene rifiutato.
create or replace function public.set_birth_year(p_year int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'non autenticato'; end if;
  if p_year is null or p_year < 1900 or p_year > extract(year from now())::int - 14 then
    raise exception 'UTY_MIN_AGE: per usare le funzioni della community servono almeno 14 anni';
  end if;
  update public.profiles set birth_year = p_year, updated_at = now()
   where id = auth.uid() and birth_year is null;
  if not found then raise exception 'anno di nascita già impostato: scrivi al supporto per correggerlo'; end if;
end $$;
revoke all on function public.set_birth_year(int) from public, anon;
grant execute on function public.set_birth_year(int) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Cancellazione account reale
--    Il front-end rimuove prima i propri file dallo Storage, poi chiama
--    questa funzione. Le righe collegate vengono eliminate a cascata.
-- ---------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'non autenticato'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------
-- 4. Tabelle di sola lettura (dati pubblici gestiti dagli admin)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['schools','book','maturita_tracce'] loop
    if to_regclass('public.'||t) is not null then
      execute format('alter table public.%I enable row level security', t);
      perform public._uty_drop_policies(format('public.%I', t)::regclass);
      execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t||'_public_read', t);
      execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t||'_admin_write', t);
      execute format('revoke insert, update, delete, truncate on public.%I from anon', t);
      execute format('grant select on public.%I to anon, authenticated', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 5. Recensioni dei professori: funzione rimossa (rischio diffamazione).
--    Si cancellano i dati e si blocca la tabella. Per eliminarla del
--    tutto, dopo aver verificato, esegui:  drop table public.professori_recensioni;
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.professori_recensioni') is not null then
    delete from public.professori_recensioni;
    alter table public.professori_recensioni enable row level security;
    perform public._uty_drop_policies('public.professori_recensioni');
    revoke all on public.professori_recensioni from anon, authenticated;
  end if;
end $$;

commit;
