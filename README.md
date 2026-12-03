# UpToYou

Sito statico di orientamento scolastico (HTML/CSS/JS senza build), pubblicato su GitHub Pages, con Supabase per account, database e foto.

## Struttura
```
/                    pagine principali (index, test, scuola, login, registrazione, privacy, termini, contatti…)
css/                 style.css (tema comune), auth.css, scuola.css, fonts.css, vendor/ (Font Awesome locale)
fonts/               Poppins e Montserrat ospitati sul sito (niente Google Fonts)
img/                 immagini ottimizzate (WebP) e icone PWA
js/
  vendor/            supabase-js 2.119.1 (copia locale, versione fissata)
  supabase-client.js UNICO punto di configurazione di Supabase
  utils.js           escape anti-XSS (UTY.esc, UTY.safeUrl, UTY.jsArg), toast, helper DOM
  app.js             navbar/login, menu mobile, service worker con avviso di aggiornamento
  auth.js            logica condivisa di login, registrazione, recupero e nuova password
  scuola.js          pagina scuola: recensioni guidate, foto, segnalazioni, risposte, verifica
  share-card.js      card condivisibile del risultato del test
  moderazione.js     pannello moderatori
indirizzi/           schede degli indirizzi di studio
materie/             orientamento rapido per materia
mappe/               mappe di licei, tecnici e professionali
lezioni/             sezioni lezioni (in sviluppo)
supabase/            migrazioni SQL e istruzioni (vedi supabase/README.md)
```

## Ordine degli script in ogni pagina
`js/vendor/supabase-2.119.1.min.js` → `js/supabase-client.js` → `js/utils.js` → `js/app.js` → script della pagina.

## Regole
- Mai `innerHTML` con dati del database o dell'utente senza `UTY.esc()` (oppure `textContent`).
- Le regole di sicurezza vere stanno nel database (RLS e trigger): il browser non è affidabile.
- Ad ogni rilascio aumenta `VERSION` in `service-worker.js`.
