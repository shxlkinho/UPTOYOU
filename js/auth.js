/**
 * Logica condivisa delle pagine di autenticazione.
 * Ogni pagina dichiara <body data-auth-page="login|register|recover|update">
 * e usa la stessa struttura di form (.field, .field-error, .alert, .auth-submit).
 */
(function () {
  'use strict';
  var sb = window.supabaseClient;
  var BASE = window.UTY_BASE || new URL('./', location.href).href;
  var MIN_AGE = 14;
  var MIN_PASSWORD = 8;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  // ---------- messaggi d'errore comprensibili ----------
  function mapError(err) {
    var m = String((err && (err.message || err.error_description)) || err || '').toLowerCase();
    if (m.indexOf('invalid login credentials') > -1) return 'Email o password non corretti.';
    if (m.indexOf('email not confirmed') > -1) return 'Devi ancora confermare la tua email.';
    if (m.indexOf('user already registered') > -1) return 'Esiste già un account con questa email.';
    if (m.indexOf('database error saving new user') > -1 || m.indexOf('uty_min_age') > -1)
      return 'Registrazione non riuscita: per creare un account servono almeno ' + MIN_AGE + ' anni.';
    if (m.indexOf('password should be at least') > -1 || m.indexOf('weak') > -1) return 'La password è troppo debole: usa almeno ' + MIN_PASSWORD + ' caratteri, con lettere e numeri.';
    if (m.indexOf('same password') > -1 || m.indexOf('different from the old') > -1) return 'La nuova password deve essere diversa da quella attuale.';
    if (m.indexOf('rate limit') > -1 || m.indexOf('too many') > -1 || m.indexOf('security purposes') > -1) return 'Troppi tentativi. Attendi qualche minuto e riprova.';
    if (m.indexOf('failed to fetch') > -1 || m.indexOf('network') > -1) return 'Connessione assente. Controlla internet e riprova.';
    if (m.indexOf('expired') > -1 || m.indexOf('invalid') > -1 && m.indexOf('token') > -1) return 'Il link è scaduto o non è valido. Richiedine uno nuovo.';
    return 'Si è verificato un errore. Riprova tra poco.';
  }

  // ---------- helpers UI ----------
  function $(sel, root) { return (root || document).querySelector(sel); }

  function setFieldError(input, message) {
    var field = input.closest('.field, .check');
    if (!field) return;
    field.classList.toggle('has-error', !!message);
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
    var errEl = field.querySelector('.field-error');
    if (errEl) errEl.textContent = message || '';
  }

  function clearErrors(form) {
    form.querySelectorAll('.has-error').forEach(function (f) { f.classList.remove('has-error'); });
    form.querySelectorAll('[aria-invalid]').forEach(function (i) { i.setAttribute('aria-invalid', 'false'); });
    hideAlert(form);
  }

  function showAlert(form, type, message, extraNode) {
    var a = form.querySelector('.alert') || document.querySelector('.alert');
    if (!a) return;
    a.className = 'alert alert--' + type + ' is-visible';
    a.setAttribute('role', type === 'error' ? 'alert' : 'status');
    a.textContent = message;
    if (extraNode) a.appendChild(extraNode);
  }
  function hideAlert(form) { var a = form.querySelector('.alert'); if (a) a.className = 'alert'; }

  function setLoading(btn, loading, label) {
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.querySelector('.btn-label').textContent;
    btn.setAttribute('aria-busy', loading ? 'true' : 'false');
    btn.disabled = !!loading;
    btn.querySelector('.btn-label').textContent = loading ? (label || 'Attendi…') : btn.dataset.label;
  }

  function focusFirstError(form) {
    var el = form.querySelector('[aria-invalid="true"]');
    if (el) el.focus();
  }

  /** Pagina di destinazione dopo il login: solo percorsi interni al sito */
  function nextUrl() {
    var raw = new URLSearchParams(location.search).get('next');
    if (raw) {
      try {
        var u = new URL(raw, BASE);
        if (u.origin === location.origin && u.href.indexOf(BASE) === 0) return u.href;
      } catch (e) { /* ignora */ }
    }
    return BASE + 'index.html';
  }

  // ---------- password ----------
  function passwordScore(p) {
    if (!p) return 0;
    var s = 0;
    if (p.length >= MIN_PASSWORD) s++;
    if (p.length >= 12) s++;
    if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
    if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
    if (p.length < MIN_PASSWORD) s = Math.min(s, 1);
    return Math.max(1, Math.min(4, s));
  }
  function validatePassword(p) {
    if (!p) return 'Inserisci una password.';
    if (p.length < MIN_PASSWORD) return 'Usa almeno ' + MIN_PASSWORD + ' caratteri.';
    if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Usa almeno una lettera e un numero.';
    return '';
  }

  function initPasswordTools(root) {
    root.querySelectorAll('[data-toggle-password]').forEach(function (btn) {
      var input = document.getElementById(btn.getAttribute('aria-controls'));
      btn.addEventListener('click', function () {
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-pressed', String(show));
        btn.setAttribute('aria-label', show ? 'Nascondi password' : 'Mostra password');
      });
    });
    root.querySelectorAll('[data-strength-for]').forEach(function (meter) {
      var input = document.getElementById(meter.getAttribute('data-strength-for'));
      var label = document.getElementById(meter.getAttribute('aria-describedby') || '');
      var words = ['', 'debole', 'discreta', 'buona', 'ottima'];
      input.addEventListener('input', function () {
        var lvl = input.value ? passwordScore(input.value) : 0;
        meter.setAttribute('data-level', String(lvl));
        if (label) label.textContent = input.value ? 'Sicurezza: ' + words[lvl] : 'Almeno ' + MIN_PASSWORD + ' caratteri, con lettere e numeri.';
      });
    });
  }

  function validateEmail(input) {
    var v = input.value.trim();
    if (!v) return 'Inserisci la tua email.';
    if (!EMAIL_RE.test(v)) return 'Controlla il formato dell\'email (es. nome@esempio.it).';
    return '';
  }

  // Validazione "on blur" non invadente: l'errore compare dopo che si lascia il campo
  function liveValidate(input, fn) {
    input.addEventListener('blur', function () { if (input.value) setFieldError(input, fn(input)); });
    input.addEventListener('input', function () {
      var f = input.closest('.field, .check');
      if (f && f.classList.contains('has-error')) setFieldError(input, fn(input));
    });
  }

  function resendButton(email, form) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'link'; b.textContent = 'Invia di nuovo l\'email di conferma';
    b.addEventListener('click', async function () {
      b.disabled = true;
      var r = await sb.auth.resend({ type: 'signup', email: email, options: { emailRedirectTo: BASE + 'index.html' } });
      showAlert(form, r.error ? 'error' : 'success', r.error ? mapError(r.error) : 'Email inviata di nuovo. Controlla anche lo spam.');
    });
    return b;
  }

  // ---------- pagine ----------
  async function redirectIfLoggedIn() {
    var r = await sb.auth.getSession();
    if (r.data.session) location.replace(nextUrl());
  }

  function initLogin() {
    var form = $('#auth-form');
    var email = $('#email'), pass = $('#password'), btn = $('.auth-submit', form);
    liveValidate(email, validateEmail);
    redirectIfLoggedIn();

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      clearErrors(form);
      var eErr = validateEmail(email), pErr = pass.value ? '' : 'Inserisci la password.';
      setFieldError(email, eErr); setFieldError(pass, pErr);
      if (eErr || pErr) return focusFirstError(form);

      setLoading(btn, true, 'Accesso in corso…');
      var r = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      if (r.error) {
        setLoading(btn, false);
        var msg = mapError(r.error);
        var extra = /confermare/.test(msg) ? resendButton(email.value.trim(), form) : null;
        showAlert(form, 'error', msg + (extra ? ' ' : ''), extra);
        pass.value = ''; pass.focus();
        return;
      }
      location.replace(nextUrl());
    });
  }

  function fillBirthYears(select) {
    var y = new Date().getFullYear();
    for (var i = y - MIN_AGE; i >= y - 100; i--) {
      var o = document.createElement('option'); o.value = String(i); o.textContent = String(i);
      select.appendChild(o);
    }
    var under = document.createElement('option');
    under.value = 'under'; under.textContent = 'Dopo il ' + (y - MIN_AGE) + ' (ho meno di ' + MIN_AGE + ' anni)';
    select.insertBefore(under, select.children[1]);
  }

  function initRegister() {
    var form = $('#auth-form');
    var nick = $('#display_name'), email = $('#email'), pass = $('#password'), year = $('#birth_year');
    var percorso = $('#percorso_studi'), terms = $('#accept_terms'), btn = $('.auth-submit', form);
    var underBox = $('#under-age-box');
    fillBirthYears(year);
    liveValidate(email, validateEmail);
    liveValidate(pass, function (i) { return validatePassword(i.value); });
    liveValidate(nick, validateNick);
    redirectIfLoggedIn();

    function validateNick(i) {
      var v = i.value.trim();
      if (!v) return '';
      if (v.length < 2 || v.length > 30) return 'Tra 2 e 30 caratteri.';
      if (/[<>]/.test(v)) return 'Caratteri non ammessi.';
      return '';
    }

    year.addEventListener('change', function () {
      var under = year.value === 'under';
      underBox.hidden = !under;
      form.querySelectorAll('[data-hide-under]').forEach(function (el) { el.hidden = under; });
      setFieldError(year, '');
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      clearErrors(form);
      var errs = [
        [nick, validateNick(nick)],
        [email, validateEmail(email)],
        [pass, validatePassword(pass.value)],
        [year, !year.value ? 'Seleziona il tuo anno di nascita.' : (year.value === 'under' ? 'Per registrarti servono almeno ' + MIN_AGE + ' anni.' : '')],
        [terms, terms.checked ? '' : 'Per continuare devi accettare i Termini e prendere visione dell\'Informativa privacy.']
      ];
      var bad = false;
      errs.forEach(function (p) { setFieldError(p[0], p[1]); if (p[1]) bad = true; });
      if (bad) return focusFirstError(form);

      setLoading(btn, true, 'Creazione account…');
      var r = await sb.auth.signUp({
        email: email.value.trim(),
        password: pass.value,
        options: {
          emailRedirectTo: BASE + 'index.html',
          data: {
            display_name: nick.value.trim() || null,
            birth_year: parseInt(year.value, 10),
            percorso_studi: percorso.value || null,
            terms_accepted_at: new Date().toISOString(),
            terms_version: '2026-11-19'
          }
        }
      });
      setLoading(btn, false);
      if (r.error) { showAlert(form, 'error', mapError(r.error)); return; }

      // Messaggio identico anche se l'email esiste già (evita di rivelare chi è iscritto)
      form.hidden = true;
      var done = $('#auth-done');
      $('#done-email').textContent = email.value.trim();
      done.hidden = false;
      $('#done-resend').addEventListener('click', async function (ev) {
        ev.currentTarget.disabled = true;
        var rr = await sb.auth.resend({ type: 'signup', email: email.value.trim(), options: { emailRedirectTo: BASE + 'index.html' } });
        UTY.toast(rr.error ? mapError(rr.error) : 'Email inviata di nuovo.', rr.error ? 'error' : 'success');
      });
      done.querySelector('h2').focus();
    });
  }

  function initRecover() {
    var form = $('#auth-form'), email = $('#email'), btn = $('.auth-submit', form);
    liveValidate(email, validateEmail);
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      clearErrors(form);
      var err = validateEmail(email);
      setFieldError(email, err);
      if (err) return focusFirstError(form);
      setLoading(btn, true, 'Invio in corso…');
      var r = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: BASE + 'aggiorna-password.html' });
      setLoading(btn, false);
      if (r.error && !/rate|too many|security/i.test(r.error.message || '')) {
        // altri errori: messaggio generico per non rivelare se l'email esiste
      } else if (r.error) { showAlert(form, 'error', mapError(r.error)); return; }
      showAlert(form, 'success', 'Se esiste un account con questa email, riceverai a breve un link per scegliere una nuova password. Controlla anche lo spam.');
      btn.disabled = true;
      setTimeout(function () { btn.disabled = false; }, 30000);
    });
  }

  function initUpdate() {
    var form = $('#auth-form'), pass = $('#password'), btn = $('.auth-submit', form);
    var invalid = $('#link-invalid');
    liveValidate(pass, function (i) { return validatePassword(i.value); });
    var ready = false;
    function enable() { ready = true; form.hidden = false; invalid.hidden = true; }
    sb.auth.onAuthStateChange(function (event, session) {
      if (event === 'PASSWORD_RECOVERY' || (session && !ready)) enable();
    });
    sb.auth.getSession().then(function (r) { if (r.data.session) enable(); });
    setTimeout(function () { if (!ready) { form.hidden = true; invalid.hidden = false; } }, 2500);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      clearErrors(form);
      var err = validatePassword(pass.value);
      setFieldError(pass, err);
      if (err) return focusFirstError(form);
      setLoading(btn, true, 'Salvataggio…');
      var r = await sb.auth.updateUser({ password: pass.value });
      setLoading(btn, false);
      if (r.error) { showAlert(form, 'error', mapError(r.error)); return; }
      showAlert(form, 'success', 'Password aggiornata. Ti stiamo portando alla home…');
      setTimeout(function () { location.replace(BASE + 'index.html'); }, 1600);
    });
  }

  function start() {
    if (!sb) { var f = $('#auth-form'); if (f) showAlert(f, 'error', 'Servizio non disponibile. Ricarica la pagina.'); return; }
    initPasswordTools(document);
    var page = document.body.getAttribute('data-auth-page');
    ({ login: initLogin, register: initRegister, recover: initRecover, update: initUpdate }[page] || function () {})();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  window.UTYAuth = { mapError: mapError, validatePassword: validatePassword, validateEmail: validateEmail, MIN_AGE: MIN_AGE };
})();
