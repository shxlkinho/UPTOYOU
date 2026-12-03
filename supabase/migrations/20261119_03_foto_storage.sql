-- =====================================================================
-- UpToYou · Migrazione 03 · Foto e Storage
-- ---------------------------------------------------------------------
--  • Foto "ufficiali": le carica SOLO un referente verificato della scuola.
--  • Foto "segnalazioni" degli studenti: nascono "pending" e diventano
--    visibili solo dopo l'approvazione di un moderatore (possono ritrarre
--    persone, anche minorenni). Il bucket diventa PRIVATO: i file si
--    leggono con URL firmati solo se la foto è approvata.
--  • Le foto già presenti vanno tutte in revisione.
--  • Limiti: 5 foto ufficiali per scuola, 5 segnalazioni al giorno per utente.
-- Richiede: migrazioni 01 e 02.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Colonne di stato
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.school_photos_problems') is not null then
    alter table public.school_photos_problems add column if not exists status text;
    update public.school_photos_problems set status = 'pending' where status is null;
    alter table public.school_photos_problems alter column status set default 'pending';
    alter table public.school_photos_problems alter column status set not null;
    alter table public.school_photos_problems add column if not exists reports int not null default 0;
    begin
      alter table public.school_photos_problems add constraint spp_status_chk check (status in ('pending','approved','rejected','hidden'));
    exception when duplicate_object then null; end;
    begin
      alter table public.school_photos_problems add constraint spp_caption_chk check (didascalia is null or char_length(didascalia) <= 200) not valid;
    exception when duplicate_object then null; end;
  end if;

  if to_regclass('public.school_photos_official') is not null then
    alter table public.school_photos_official add column if not exists status text;
    update public.school_photos_official set status = 'pending' where status is null;
    alter table public.school_photos_official alter column status set default 'approved';
    alter table public.school_photos_official alter column status set not null;
    begin
      alter table public.school_photos_official add constraint spo_status_chk check (status in ('pending','approved','rejected','hidden'));
    exception when duplicate_object then null; end;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Trigger: regole lato server
-- ---------------------------------------------------------------------
create or replace function public._uty_problem_photo_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  if auth.uid() is null then raise exception 'UTY_AUTH: accedi per segnalare'; end if;
  new.user_id := auth.uid();
  if split_part(new.storage_path, '/', 1) <> auth.uid()::text then raise exception 'percorso file non valido'; end if;
  select count(*) into v_count from public.school_photos_problems p
   where p.user_id = auth.uid() and p.created_at > now() - interval '1 day';
  if v_count >= 5 then raise exception 'UTY_RATE: massimo 5 segnalazioni al giorno'; end if;
  new.status := 'pending';
  new.reports := 0;
  new.url := null;               -- il bucket è privato: niente URL pubblici
  new.didascalia := nullif(left(btrim(new.didascalia), 200), '');
  return new;
end $$;

create or replace function public._uty_official_photo_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  if auth.uid() is null then raise exception 'non autenticato'; end if;
  if not public.is_school_member(new.school_id::text) then
    raise exception 'UTY_SCHOOL: solo i referenti verificati della scuola possono caricare foto ufficiali';
  end if;
  new.user_id := auth.uid();
  if split_part(new.storage_path, '/', 1) <> auth.uid()::text then raise exception 'percorso file non valido'; end if;
  select count(*) into v_count from public.school_photos_official p
   where p.school_id = new.school_id and p.status in ('approved','pending');
  if v_count >= 5 then raise exception 'UTY_LIMIT: massimo 5 foto ufficiali per scuola'; end if;
  new.status := 'approved';
  new.ordine := v_count;
  return new;
end $$;

do $$
begin
  if to_regclass('public.school_photos_problems') is not null then
    drop trigger if exists spp_before_insert on public.school_photos_problems;
    create trigger spp_before_insert before insert on public.school_photos_problems
      for each row execute function public._uty_problem_photo_before_insert();
    drop trigger if exists spp_block_update on public.school_photos_problems;
    create trigger spp_block_update before update on public.school_photos_problems
      for each row execute function public._uty_block_direct_update();
  end if;
  if to_regclass('public.school_photos_official') is not null then
    drop trigger if exists spo_before_insert on public.school_photos_official;
    create trigger spo_before_insert before insert on public.school_photos_official
      for each row execute function public._uty_official_photo_before_insert();
    drop trigger if exists spo_block_update on public.school_photos_official;
    create trigger spo_block_update before update on public.school_photos_official
      for each row execute function public._uty_block_direct_update();
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. RLS tabelle foto
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.school_photos_problems') is not null then
    alter table public.school_photos_problems enable row level security;
    perform public._uty_drop_policies('public.school_photos_problems');
    create policy spp_select on public.school_photos_problems for select to anon, authenticated
      using (status = 'approved' or user_id = auth.uid() or public.is_moderator());
    create policy spp_insert on public.school_photos_problems for insert to authenticated
      with check (user_id = auth.uid());
    create policy spp_delete on public.school_photos_problems for delete to authenticated
      using (user_id = auth.uid() or public.is_moderator());
    revoke update, truncate on public.school_photos_problems from anon, authenticated;
    revoke insert, delete on public.school_photos_problems from anon;
  end if;

  if to_regclass('public.school_photos_official') is not null then
    alter table public.school_photos_official enable row level security;
    perform public._uty_drop_policies('public.school_photos_official');
    create policy spo_select on public.school_photos_official for select to anon, authenticated
      using (status = 'approved' or user_id = auth.uid() or public.is_moderator());
    create policy spo_insert on public.school_photos_official for insert to authenticated
      with check (user_id = auth.uid() and public.is_school_member(school_id::text));
    create policy spo_delete on public.school_photos_official for delete to authenticated
      using (user_id = auth.uid() or public.is_moderator());
    revoke update, truncate on public.school_photos_official from anon, authenticated;
    revoke insert, delete on public.school_photos_official from anon;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. Storage
--    Elimina le vecchie policy che riguardano questi due bucket e le
--    riscrive. Le policy di altri bucket non vengono toccate.
-- ---------------------------------------------------------------------
update storage.buckets set public = false where id = 'school-photos-problems';
update storage.buckets set public = true  where id = 'school-photos-official';

do $$
declare r record;
begin
  for r in select policyname from pg_policies
           where schemaname = 'storage' and tablename = 'objects'
             and (coalesce(qual,'') || coalesce(with_check,'')) ~ 'school-photos-(official|problems)' loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
end $$;

-- Segnalazioni (bucket privato)
create policy "uty problems: upload nella propria cartella" on storage.objects for insert to authenticated
  with check (bucket_id = 'school-photos-problems' and (storage.foldername(name))[1] = auth.uid()::text
              and lower(right(name, 4)) in ('.jpg','jpeg','.png','webp'));
create policy "uty problems: lettura se approvata, propria o moderatore" on storage.objects for select to anon, authenticated
  using (bucket_id = 'school-photos-problems' and (
           (storage.foldername(name))[1] = auth.uid()::text
           or public.is_moderator()
           or exists (select 1 from public.school_photos_problems p where p.storage_path = name and p.status = 'approved')));
create policy "uty problems: cancellazione propria o moderatore" on storage.objects for delete to authenticated
  using (bucket_id = 'school-photos-problems' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_moderator()));

-- Ufficiali (bucket pubblico in lettura, scrittura solo referenti verificati)
create policy "uty official: lettura pubblica" on storage.objects for select to anon, authenticated
  using (bucket_id = 'school-photos-official');
create policy "uty official: upload referenti verificati" on storage.objects for insert to authenticated
  with check (bucket_id = 'school-photos-official'
              and (storage.foldername(name))[1] = auth.uid()::text
              and public.is_school_member((storage.foldername(name))[2])
              and lower(right(name, 4)) in ('.jpg','jpeg','.png','webp'));
create policy "uty official: cancellazione propria o moderatore" on storage.objects for delete to authenticated
  using (bucket_id = 'school-photos-official' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_moderator()));

commit;
