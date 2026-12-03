# Supabase · come applicare le modifiche

Il sito è statico: **la sicurezza dei dati la fa il database** (Row Level Security).
La chiave nel browser (`sb_publishable_…`) è pubblica per natura; quello che conta sono le policy qui sotto.

## 1. Prima di tutto
1. Supabase → **Database → Backups**: verifica che ci sia un backup recente (oppure prova tutto su un progetto di test).
2. **SQL Editor** → incolla ed esegui `00_ispezione.sql`. Salva il risultato (soprattutto le policy attuali).

## 2. Migrazioni (in ordine)
| File | Cosa fa |
|---|---|
| `migrations/20261119_01_base_sicurezza.sql` | profili con ruolo protetto, età minima 14 anni lato server, cancellazione account reale, tabelle pubbliche in sola lettura, blocco e svuotamento di `professori_recensioni` |
| `migrations/20261119_02_recensioni_moderazione.sql` | recensioni guidate, moderazione lato server, segnalazioni sicure, diritto di risposta, scuole verificate, migrazione delle vecchie recensioni |
| `migrations/20261119_03_foto_storage.sql` | foto in moderazione, bucket segnalazioni privato, foto ufficiali solo per scuole verificate |
| `migrations/20261119_04_viste_security_invoker.sql` | risolve l'avviso "Security Definer View": le viste rispettano la RLS, il pubblico legge solo righe approvate e colonne pubbliche |

Sono idempotenti (si possono rieseguire). Sono state provate su PostgreSQL 16 con un ambiente che imita Supabase (auth, storage, ruoli `anon`/`authenticated`): 30 test su permessi, falsificazioni e abusi.

## 3. Nominare i moderatori
```sql
-- tu come amministratore
update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'info.uptoyou.team@gmail.com');
-- un moderatore (es. il co-founder)
update public.profiles set role = 'moderator' where id = (select id from auth.users where email = 'EMAIL_DEL_MODERATORE');
```
I moderatori usano la pagina `moderazione.html` del sito.

## 4. Impostazioni da cambiare nella dashboard
**Authentication → Sign In / Providers → Email**
- "Confirm email" **attivo**.
- Lunghezza minima password: **8**; attiva "Leaked password protection" se disponibile nel tuo piano.

**Authentication → URL Configuration**
- Site URL: `https://shxlkinho.github.io/UPTOYOU/`
- Redirect URLs (aggiungi):
  - `https://shxlkinho.github.io/UPTOYOU/index.html`
  - `https://shxlkinho.github.io/UPTOYOU/aggiorna-password.html`
  - `http://localhost:*/**` (solo se provi in locale)

**Authentication → Rate Limits**: lascia i limiti predefiniti o abbassali (sign-up ed email).

**Storage**
- `school-photos-problems`: privato (lo fa la migrazione 03), limite file **2 MB**, MIME `image/jpeg, image/png, image/webp`.
- `school-photos-official`: pubblico, limite **3 MB**, stessi MIME.

## 5. Impostazioni della moderazione
Nella tabella `uty_settings`:
- `auto_approve_clean_reviews` = `false` (predefinito): **ogni** recensione nuova aspetta un moderatore. Se il volume cresce, metti `true`: le recensioni senza segnali sospetti escono subito, le altre restano in coda.
- `review_min_account_age_hours` = `24`, `review_max_per_day` = `3`, `report_hide_threshold` = `3`.

## 6. Minori
- Da oggi la registrazione richiede almeno 14 anni (controllo nel database, non aggirabile dal browser).
- La query 5 di `00_ispezione.sql` elenca gli account creati dichiarando meno di 14 anni. Va deciso cosa farne: la scelta più prudente è avvisarli via email ed eliminarli dopo un periodo di preavviso (per esempio 15 giorni).

## 7. Dopo la verifica
- Se tutto funziona puoi eliminare le vecchie tabelle:
  `drop table public.professori_recensioni;` e, quando non serve più come archivio, `drop table public.recensioni;`.
- Elimina la Edge Function `AI-api` se non la usi più (il Mentor AI è stato rimosso dal sito).
