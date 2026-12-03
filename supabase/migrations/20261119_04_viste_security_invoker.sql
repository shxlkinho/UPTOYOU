-- =====================================================================
-- UpToYou · Migrazione 04 · Risolve l'avviso "Security Definer View"
-- ---------------------------------------------------------------------
-- Prima: le viste public_school_reviews / public_school_rating giravano
-- con i permessi del proprietario e scavalcavano la RLS.
-- Ora:
--   • le viste usano security_invoker = true (rispettano RLS e permessi
--     di chi legge);
--   • chiunque può leggere da school_reviews SOLO le righe approvate
--     (più le proprie e, per i moderatori, tutte) e SOLO le colonne
--     pubbliche: autore, segnali e note di moderazione non sono leggibili;
--   • le colonne riservate passano da due funzioni server:
--       my_school_review(scuola)  → stato della propria recensione
--       mod_review_queue()        → coda per i moderatori
-- Richiede: migrazioni 01 e 02. Si può rieseguire.
-- =====================================================================

begin;

-- 1. Righe visibili --------------------------------------------------------
drop policy if exists reviews_select_own_or_mod on public.school_reviews;
drop policy if exists reviews_select_public     on public.school_reviews;
create policy reviews_select_public on public.school_reviews for select to anon, authenticated
  using (status = 'approved' or author_id = auth.uid() or public.is_moderator());

-- 2. Colonne visibili (la RLS filtra le righe, i GRANT filtrano le colonne)
revoke select on public.school_reviews from anon, authenticated;
grant select (id, school_id, relation, school_year_from, school_year_to, indirizzo,
              r_didattica, r_strutture, r_organizzazione, r_clima, r_orientamento,
              pro, contro, consiglio, consigliata, is_legacy, legacy_rating, legacy_text,
              status, created_at)
  on public.school_reviews to anon, authenticated;
grant insert, delete on public.school_reviews to authenticated;

-- Le risposte delle scuole: lettura pubblica solo delle colonne utili
revoke select on public.school_responses from anon;
grant select (id, review_id, body, status, created_at, updated_at) on public.school_responses to anon;

-- 3. Viste che rispettano la RLS ------------------------------------------
create or replace view public.public_school_reviews with (security_invoker = true) as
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

create or replace view public.public_school_rating with (security_invoker = true) as
select school_id, count(*)::int as n_recensioni, round(avg(voto), 1) as media,
       round(avg(r_didattica), 1) as didattica, round(avg(r_strutture), 1) as strutture,
       round(avg(r_organizzazione), 1) as organizzazione, round(avg(r_clima), 1) as clima,
       round(avg(r_orientamento), 1) as orientamento,
       round(100.0 * avg(case when consigliata then 1 when consigliata = false then 0 end))::int as perc_consigliata
from public.public_school_reviews group by school_id;

grant select on public.public_school_reviews, public.public_school_rating to anon, authenticated;

-- 4. Funzioni per le colonne riservate --------------------------------------
create or replace function public.my_school_review(p_school text)
returns table (status text, moderation_note text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.status, r.moderation_note, r.created_at
  from public.school_reviews r
  where r.author_id = auth.uid() and r.school_id::text = p_school
  limit 1;
$$;
revoke all on function public.my_school_review(text) from public, anon;
grant execute on function public.my_school_review(text) to authenticated;

create or replace function public.mod_review_queue()
returns setof public.school_reviews
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then raise exception 'solo i moderatori'; end if;
  return query
    select * from public.school_reviews r
    where r.status in ('pending', 'hidden')
      and not public.is_school_member(r.school_id::text)   -- niente conflitti di interessi
    order by r.created_at asc
    limit 50;
end $$;
revoke all on function public.mod_review_queue() from public, anon;
grant execute on function public.mod_review_queue() to authenticated;

commit;

-- ---------------------------------------------------------------------
-- Controllo (sola lettura): deve restituire 0 righe
--   select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
--   where n.nspname = 'public' and c.relkind = 'v'
--     and not coalesce(c.reloptions::text[] @> array['security_invoker=true'], false);
-- ---------------------------------------------------------------------
