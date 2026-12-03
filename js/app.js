/**
 * Script comune a tutte le pagine: menu mobile, slider, stato di login
 * nella navbar, logout e registrazione del service worker.
 * Ordine di caricamento: vendor/supabase → supabase-client.js → utils.js → app.js
 */
(function () {
  'use strict';

  // Percorso della root del sito, valido anche per le pagine in sottocartella
  var scriptEl = document.currentScript;
  var BASE = scriptEl ? new URL('..', scriptEl.src).href : './';
  window.UTY_BASE = BASE;

  // ---------------- Menu mobile ----------------
  function initMobileMenu() {
    var btn = document.getElementById('mobile-menu-btn');
    var nav = document.getElementById('nav-links-container');
    if (!btn || !nav) return;
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = nav.classList.toggle('active');
      btn.classList.toggle('active', open);
      btn.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', function (e) {
      if (nav.classList.contains('active') && !nav.contains(e.target) && !btn.contains(e.target)) {
        nav.classList.remove('active'); btn.classList.remove('active'); btn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('active')) { nav.classList.remove('active'); btn.classList.remove('active'); btn.focus(); }
    });
  }

  // ---------------- Slider home ----------------
  function initSlider() {
    var track = document.querySelector('.slider-track');
    var slides = document.querySelectorAll('.slide');
    if (!track || slides.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var i = 0;
    setInterval(function () {
      i = (i + 1) % slides.length;
      track.style.transform = 'translateX(-' + (i * 100) + 'vw)';
    }, 4000);
  }

  // ---------------- Navbar / autenticazione ----------------
  var ICON_USER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
  var ICON_GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg>';
  var ICON_OUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

  function displayName(user) {
    var m = user.user_metadata || {};
    return m.display_name || m.full_name || (user.email ? user.email.split('@')[0] : 'utente');
  }

  window.updateNavbar = function (session) {
    var box = document.getElementById('auth-nav-item');
    if (!box) return;
    var esc = window.UTY ? window.UTY.esc : function (s) { return s; };
    if (session && session.user) {
      box.className = 'user-menu-wrapper';
      box.innerHTML =
        '<button type="button" class="user-welcome-box" aria-haspopup="true" aria-expanded="false">' +
          (session.user.is_anonymous ? 'Accesso <span>classe</span>' : 'Ciao, <span>' + esc(displayName(session.user)) + '</span>') +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>' +
        '</button>' +
        '<ul class="user-dropdown-menu">' +
          (session.user.is_anonymous
            ? '<li><a href="' + BASE + 'classe.html">' + ICON_USER + ' La mia classe</a></li>'
            : '<li><a href="' + BASE + 'profilo.html">' + ICON_USER + ' Il mio profilo</a></li>' +
              '<li><a href="' + BASE + 'classe.html">' + ICON_USER + ' Le mie classi</a></li>' +
              '<li><a href="' + BASE + 'impostazioni.html">' + ICON_GEAR + ' Impostazioni</a></li>') +
          '<li class="menu-divider" role="separator"></li>' +
          '<li><button type="button" class="btn-logout-item" data-action="logout">' + ICON_OUT + ' Esci</button></li>' +
        '</ul>';
      var toggle = box.querySelector('.user-welcome-box');
      toggle.addEventListener('click', function () {
        var open = box.classList.toggle('open');
        toggle.setAttribute('aria-expanded', String(open));
      });
      box.querySelector('[data-action="logout"]').addEventListener('click', window.handleLogout);
    } else {
      box.className = 'nav-auth-buttons';
      box.innerHTML =
        '<a href="' + BASE + 'login.html" class="nav-box btn-login">Accedi</a>' +
        '<a href="' + BASE + 'registrazione.html" class="nav-box btn-register">Registrati</a>';
    }
  };

  window.handleLogout = async function () {
    if (!window.supabaseClient) return;
    var res = await window.supabaseClient.auth.signOut();
    if (res.error) { window.UTY ? UTY.toast('Errore durante l\'uscita. Riprova.', 'error') : null; return; }
    window.location.href = BASE + 'index.html';
  };

  function initAuth() {
    if (!window.supabaseClient) { window.updateNavbar(null); return; }
    window.supabaseClient.auth.getSession().then(function (r) { window.updateNavbar(r.data.session); });
    window.supabaseClient.auth.onAuthStateChange(function (_event, session) { window.updateNavbar(session); });
  }

  // ---------------- Service worker con avviso di aggiornamento ----------------
  function initServiceWorker() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(BASE + 'service-worker.js', { scope: BASE }).then(function (reg) {
        if (!reg) return;
        function offerUpdate(worker) {
          if (!window.UTY) { worker.postMessage({ type: 'SKIP_WAITING' }); return; }
          var bar = UTY.el('div', { class: 'uty-update-bar', role: 'status' }, [
            UTY.el('span', { text: 'È disponibile una nuova versione di UpToYou.' }),
            UTY.el('button', { type: 'button', text: 'Aggiorna', onclick: function () { worker.postMessage({ type: 'SKIP_WAITING' }); } })
          ]);
          document.body.appendChild(bar);
        }
        if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(nw);
          });
        });
        // controlla aggiornamenti anche quando l'app resta aperta a lungo
        setInterval(function () { reg.update().catch(function () {}); }, 60 * 60 * 1000);
      }).catch(function (err) { console.warn('[UpToYou] Service worker non registrato:', err); });

      var refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (refreshing) return; refreshing = true; window.location.reload();
      });
    });
  }

  function start() { initMobileMenu(); initSlider(); initAuth(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  initServiceWorker();
})();
