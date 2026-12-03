-- =====================================================================
-- UpToYou · Ispezione dello stato ATTUALE del database (sola lettura)
-- Eseguila PRIMA delle migrazioni e conserva il risultato: serve a
-- confrontare le policy vecchie con le nuove e a ripristinare in caso
-- di problemi. Non modifica nulla.
-- =====================================================================

-- 1. Tabelle pubbliche e stato RLS
select c.relname as tabella, c.relrowsecurity as rls_attiva, c.relforcerowsecurity as rls_forzata
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by 1;

-- 2. Tutte le policy esistenti (public + storage)
select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname in ('public','storage')
order by schemaname, tablename, policyname;

-- 3. Colonne delle tabelle usate dal sito
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('schools','recensioni','professori_recensioni','profiles','school_photos_official',
                     'school_photos_problems','maturita_tracce','book')
order by table_name, ordinal_position;

-- 4. Bucket di Storage
select id, public, file_size_limit, allowed_mime_types from storage.buckets;

-- 5. Utenti che alla registrazione hanno dichiarato meno di 14 anni
--    (da gestire manualmente: vedi README, sezione "Minori")
select id, email, created_at, raw_user_meta_data->>'eta' as eta_dichiarata
from auth.users
where (raw_user_meta_data->>'eta') ~ '^[0-9]+$' and (raw_user_meta_data->>'eta')::int < 14
order by created_at;

-- 6. Quante recensioni ci sono e quante nominano un docente
select count(*) as totali,
       count(*) filter (where testo ~ '([Pp]rof|[Pp]rofessor|[Mm]aestr|[Dd]ocente)') as citano_docenti
from public.recensioni;
