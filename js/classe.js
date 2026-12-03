/* Accesso classe: alunni (sessione anonima + codice + numero) e docenti
   (creano, aprono, chiudono, eliminano le classi e vedono i risultati).
   Tutta la logica di sicurezza è nel database (migrazione 06). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return window.UTY ? UTY.esc(s == null ? '' : s) : String(s == null ? '' : s); };
  var sb = function () { return window.supabaseClient; };
  var toast = function (m, t) { if (window.UTY && UTY.toast) UTY.toast(m, t); };

  var ERR = {
    UTY_CLASS_JOIN: 'Codice o numero non validi, oppure la classe non è aperta. Chiedi al docente di aprirla.',
    UTY_CLASS_SESSION: 'Sei collegato con un account personale: esci prima di entrare con la classe.',
    UTY_TEACHER: 'Per creare una classe serve un account adulto: inserisci l\'anno di nascita nelle Impostazioni.'
  };
  function errText(e) {
    var m = (e && (e.message || e.error_description)) || '';
    for (var k in ERR) if (m.indexOf(k) !== -1) return ERR[k];
    if (/anonymous sign-ins are disabled/i.test(m)) return 'L\'accesso classe non è ancora attivo. Riprova più tardi.';
    if (/rate limit/i.test(m)) return 'Troppi accessi da questa rete in poco tempo. Riprova tra qualche minuto.';
    var mm = m.match(/UTY_[A-Z_]+: (.*)/);
    return mm ? mm[1] : 'Si è verificato un errore. Riprova.';
  }
  function timeHM(iso) { var d = new Date(iso); return d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }); }

  async function session() { return (await sb().auth.getSession()).data.session; }

  // ---------------- alunno ----------------
  function renderJoin(personal) {
    var box = $('student-box');
    if (personal) {
      box.innerHTML = '<p class="muted">Sei collegato con un account personale. Per entrare con la classe usa un altro dispositivo oppure esci.</p>' +
        '<div class="cl-actions"><button type="button" class="btn" id="st-logout">Esci dall\'account</button></div>';
      $('st-logout').addEventListener('click', async function () { await sb().auth.signOut(); location.reload(); });
      return;
    }
    box.innerHTML =
      '<p class="muted">Inserisci il codice che ti ha dato il docente e il tuo numero.</p>' +
      '<form id="join-form" novalidate>' +
        '<div class="field"><label for="j-code">Codice classe</label>' +
          '<input class="input cl-code-input" id="j-code" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" required placeholder="ES. K7M3QA"></div>' +
        '<div class="field"><label for="j-seat">Il tuo numero</label>' +
          '<input class="input" id="j-seat" type="number" min="1" max="40" inputmode="numeric" required placeholder="es. 7"></div>' +
        '<button type="submit" class="auth-submit" id="j-submit"><span class="spinner" aria-hidden="true"></span><span>Entra</span></button>' +
      '</form>';
    $('join-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var code = $('j-code').value.trim().toUpperCase();
      var seat = parseInt($('j-seat').value, 10);
      if (!/^[A-Z0-9]{6}$/.test(code)) { toast('Il codice ha 6 caratteri.', 'error'); $('j-code').focus(); return; }
      if (!(seat >= 1 && seat <= 40)) { toast('Inserisci il tuo numero (da 1 a 40).', 'error'); $('j-seat').focus(); return; }
      var btn = $('j-submit'); btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
      try {
        var s = await session();
        if (!s) {
          var a = await sb().auth.signInAnonymously();
          if (a.error) throw a.error;
        }
        var r = await sb().rpc('join_class', { p_code: code, p_seat: seat });
        if (r.error) throw r.error;
        renderStudent();
      } catch (err) {
        toast(errText(err), 'error');
        btn.removeAttribute('aria-busy'); btn.disabled = false;
      }
    });
  }

  async function renderStudent() {
    var box = $('student-box');
    var r = await sb().rpc('my_class_seat');
    var d = r.data;
    if (!d) { renderJoin(false); return; }
    var res = d.top_3_schools && d.top_3_schools.length
      ? '<p>Il tuo risultato: <strong>' + esc(d.top_3_schools[0]) + '</strong>' + (d.top_3_schools[1] ? ', poi ' + esc(d.top_3_schools.slice(1).join(' e ')) : '') + '.</p>'
      : '<p class="muted">Non hai ancora fatto il test.</p>';
    box.innerHTML = '<div class="cl-student"><p class="muted">' + esc(d.class_name) + (d.school_name ? ' · ' + esc(d.school_name) : '') + '</p>' +
      '<div class="seat">Utente ' + esc(d.seat_no) + '</div>' + res +
      '<div class="cl-actions"><a class="btn btn-primary-grad" href="test.html">' + (d.top_3_schools ? 'Rifai il test' : 'Fai il test') + '</a>' +
      '<button type="button" class="btn" id="st-exit">Esci</button></div>' +
      '<p class="muted" style="margin-top:14px">Hai sbagliato numero? Esci e rientra con quello giusto.</p></div>';
    $('st-exit').addEventListener('click', async function () { await sb().auth.signOut(); location.reload(); });
  }

  // ---------------- docente ----------------
  function renderTeacherLogin() {
    $('teacher-box').innerHTML =
      '<p class="muted">Per creare una classe accedi con il tuo account personale (serve avere almeno 18 anni).</p>' +
      '<div class="cl-actions" style="justify-content:flex-start"><a class="btn btn-primary-grad" href="login.html?next=classe.html" style="color:#000">Accedi</a>' +
      '<a class="btn" href="registrazione.html">Registrati</a></div>';
  }

  async function renderTeacher() {
    var box = $('teacher-box');
    box.innerHTML =
      '<form id="create-form" class="cl-create" novalidate>' +
        '<div class="field"><label for="c-name">Nome della classe</label><input class="input" id="c-name" maxlength="60" required placeholder="es. 3B 2026/27"></div>' +
        '<div class="field"><label for="c-school">Scuola <span class="optional">(facoltativo)</span></label><input class="input" id="c-school" maxlength="120" placeholder="es. IC Certaldo"></div>' +
        '<div class="field"><label for="c-size">Numero di alunni</label><input class="input" id="c-size" type="number" min="1" max="40" required value="25"></div>' +
        '<button type="submit" class="auth-submit" id="c-submit"><span class="spinner" aria-hidden="true"></span><span>Crea la classe</span></button>' +
      '</form><div id="class-list"></div>';
    $('create-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var name = $('c-name').value.trim(), size = parseInt($('c-size').value, 10);
      if (name.length < 2) { toast('Dai un nome alla classe.', 'error'); $('c-name').focus(); return; }
      if (!(size >= 1 && size <= 40)) { toast('Da 1 a 40 alunni.', 'error'); $('c-size').focus(); return; }
      var btn = $('c-submit'); btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
      var r = await sb().rpc('create_class', { p_name: name, p_size: size, p_school: $('c-school').value.trim() || null });
      btn.removeAttribute('aria-busy'); btn.disabled = false;
      if (r.error) { toast(errText(r.error), 'error'); return; }
      toast('Classe creata. Codice: ' + r.data.code, 'success');
      $('create-form').reset(); $('c-size').value = 25;
      loadClasses();
    });
    loadClasses();
    // aggiornamento automatico mentre la pagina è in primo piano
    setInterval(function () { if (!document.hidden) loadClasses(true); }, 20000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) loadClasses(true); });
  }

  async function loadClasses(quiet) {
    var list = $('class-list');
    var r = await sb().rpc('my_classes');
    if (r.error) { list.innerHTML = '<p class="muted">' + esc(errText(r.error)) + '</p>'; return; }
    var classes = r.data || [];
    if (!classes.length) { list.innerHTML = '<p class="muted" style="margin-top:16px">Non hai ancora creato classi.</p>'; return; }
    var openIds = Array.prototype.map.call(list.querySelectorAll('.cl-class details[open]'), function (d) { return d.closest('.cl-class').getAttribute('data-id'); });
    if (quiet && list.querySelector('select:focus')) return;   // il docente sta scegliendo la durata
    list.innerHTML = classes.map(function (c) {
      var seats = c.seats || [];
      var joined = seats.filter(function (s) { return s.joined; }).length;
      var done = seats.filter(function (s) { return s.top_3_schools && s.top_3_schools.length; }).length;
      var status = c.open_until
        ? '<span class="badge badge--success">Aperta fino alle ' + esc(timeHM(c.open_until)) + '</span>'
        : '<span class="badge badge--muted">Chiusa</span>';
      var rows = seats.map(function (s) {
        var t = s.top_3_schools || [];
        return '<tr><td>Utente ' + esc(s.seat_no) + '</td><td>' + (s.joined ? 'sì' : '–') + '</td><td>' + esc(t[0] || '') + '</td><td>' + esc(t[1] || '') + '</td><td>' + esc(t[2] || '') + '</td></tr>';
      }).join('');
      return '<article class="cl-class" data-id="' + esc(c.id) + '">' +
        '<div class="cl-class-head"><div><h3>' + esc(c.name) + '</h3><p class="muted" style="margin:4px 0 0">' + esc(c.school_name || '') + (c.school_name ? ' · ' : '') + esc(c.size) + ' alunni · ' + done + ' test fatti</p></div>' +
        '<div class="cl-code" aria-label="Codice classe ' + esc(c.code.split('').join(' ')) + '">' + esc(c.code) + '</div></div>' +
        '<div class="cl-row"><span class="cl-status">' + status + '</span>' +
          '<select class="select" aria-label="Durata apertura"><option value="45">45 minuti</option><option value="60" selected>1 ora</option><option value="120">2 ore</option><option value="300">5 ore</option></select>' +
          '<button type="button" class="btn btn-primary-grad" data-act="open">' + (c.open_until ? 'Prolunga' : 'Apri') + '</button>' +
          (c.open_until ? '<button type="button" class="btn" data-act="close">Chiudi</button>' : '') +
          '<button type="button" class="btn btn-danger" data-act="delete">Elimina</button></div>' +
        '<details class="cl-results"><summary>Risultati (' + done + '/' + esc(c.size) + ') · entrati ' + joined + '</summary>' +
          '<table><thead><tr><th>Numero</th><th>Entrato</th><th>1ª scelta</th><th>2ª</th><th>3ª</th></tr></thead><tbody>' + rows + '</tbody></table>' +
          '<div class="cl-row"><button type="button" class="btn" data-act="print">Stampa</button></div></details>' +
      '</article>';
    }).join('');

    list.querySelectorAll('.cl-class').forEach(function (art) {
      var id = art.getAttribute('data-id');
      if (openIds.indexOf(id) !== -1) art.querySelector('details').open = true;
      art.querySelectorAll('[data-act]').forEach(function (b) {
        b.addEventListener('click', async function () {
          var act = b.getAttribute('data-act');
          if (act === 'print') { art.querySelector('details').open = true; window.print(); return; }
          if (act === 'delete' && !window.confirm('Eliminare la classe e tutti i risultati? Non si può annullare.')) return;
          b.disabled = true;
          var r = act === 'delete' ? await sb().rpc('delete_class', { p_class: id })
                : await sb().rpc('set_class_open', { p_class: id, p_minutes: act === 'close' ? 0 : parseInt(art.querySelector('select').value, 10) });
          if (r.error) { toast(errText(r.error), 'error'); b.disabled = false; return; }
          toast(act === 'delete' ? 'Classe eliminata.' : act === 'close' ? 'Classe chiusa.' : 'Classe aperta: gli alunni possono entrare.', 'success');
          loadClasses();
        });
      });
    });
  }

  document.addEventListener('DOMContentLoaded', async function () {
    if (!sb()) { $('student-box').innerHTML = $('teacher-box').innerHTML = '<p class="muted">Servizio non disponibile. Riprova più tardi.</p>'; return; }
    var s = await session();
    if (s && s.user && s.user.is_anonymous) {
      renderStudent();
      $('teacher-box').innerHTML = '<p class="muted">Sei entrato come alunno. Per gestire le classi esci e accedi con il tuo account.</p>';
    } else if (s) {
      renderJoin(true);
      renderTeacher();
    } else {
      renderJoin(false);
      renderTeacherLogin();
    }
  });
})();
