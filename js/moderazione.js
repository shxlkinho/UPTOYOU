/**
 * Pannello di moderazione (solo ruoli moderator/admin).
 * La pagina è accessibile a chiunque, ma il database restituisce dati e
 * accetta decisioni solo dai moderatori (is_moderator() lato server).
 */
(function () {
  'use strict';
  var sb = window.supabaseClient, esc = UTY.esc;
  var RELATION = { studente: 'Studente', ex_studente: 'Ex studente', genitore: 'Genitore' };
  var FLAG = { persona_identificabile: 'Persona identificabile', email: 'Email', telefono: 'Telefono', link: 'Link', handle_social: 'Profilo social',
               linguaggio_offensivo: 'Linguaggio offensivo', accusa_grave: 'Accusa grave', maiuscolo: 'Tutto maiuscolo' };
  var REASONS = ['Nomina o rende identificabile una persona', 'Linguaggio offensivo o discriminatorio', 'Contiene dati personali o contatti',
                 'Accuse non verificabili', 'Non pertinente / spam', 'Foto con persone riconoscibili', 'Non sembra un\'esperienza diretta'];
  var schoolNames = {};
  function $(id) { return document.getElementById(id); }

  async function names(ids) {
    ids = ids.filter(function (i) { return i !== null && i !== undefined && !(i in schoolNames); });
    if (!ids.length) return;
    var r = await sb.from('schools').select('id, "DENOMINAZIONESCUOLA"').in('id', Array.from(new Set(ids)));
    (r.data || []).forEach(function (s) { schoolNames[s.id] = s.DENOMINAZIONESCUOLA; });
  }

  function flags(arr) {
    return (arr || []).map(function (f) { return '<span class="badge badge--warn">' + esc(FLAG[f] || f) + '</span>'; }).join(' ');
  }

  function actions(type, id, extra) {
    var opts = REASONS.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('');
    return '<div class="mod-actions" data-type="' + esc(type) + '" data-id="' + esc(id) + '">' +
      '<button type="button" class="btn btn-primary-grad" data-status="approved">Approva</button>' +
      '<select aria-label="Motivo del rifiuto"><option value="">Motivo del rifiuto…</option>' + opts + '</select>' +
      '<button type="button" class="btn btn-danger" data-status="' + (type === 'member' ? 'rejected' : 'rejected') + '">Rifiuta</button>' +
      (extra || '') + '</div>';
  }

  function bindActions(root, reload) {
    root.querySelectorAll('.mod-actions button[data-status]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var wrap = b.closest('.mod-actions');
        var status = b.getAttribute('data-status');
        var reason = wrap.querySelector('select') ? wrap.querySelector('select').value : '';
        if (status === 'rejected' && !reason) { UTY.toast('Scegli il motivo del rifiuto: verrà mostrato all\'autore.', 'error'); return; }
        b.disabled = true;
        var r = await sb.rpc('moderate_content', { p_type: wrap.getAttribute('data-type'), p_id: wrap.getAttribute('data-id'), p_status: status, p_reason: reason || null });
        if (r.error) { UTY.toast(r.error.message, 'error'); b.disabled = false; return; }
        UTY.toast(status === 'approved' ? 'Approvato.' : 'Rifiutato.', 'success');
        reload();
      });
    });
  }

  async function loadReviews() {
    var box = $('q-reviews');
    var r = await sb.rpc('mod_review_queue');
    var rows = r.data || [];
    $('c-reviews').textContent = rows.length;
    await names(rows.map(function (x) { return x.school_id; }));
    box.innerHTML = rows.length ? rows.map(function (x) {
      var body = x.is_legacy
        ? '<p class="mod-text">' + esc(x.legacy_text) + '</p><p class="muted small">Recensione del vecchio sistema · voto ' + esc(x.legacy_rating) + '/5</p>'
        : '<p><b>Pro:</b> <span class="mod-text">' + esc(x.pro) + '</span></p><p><b>Contro:</b> <span class="mod-text">' + esc(x.contro) + '</span></p>' +
          (x.consiglio ? '<p><b>Consiglio:</b> <span class="mod-text">' + esc(x.consiglio) + '</span></p>' : '') +
          '<p class="muted small">Voti: didattica ' + esc(x.r_didattica) + ', strutture ' + esc(x.r_strutture) + ', organizzazione ' + esc(x.r_organizzazione) + ', clima ' + esc(x.r_clima) + ', orientamento ' + esc(x.r_orientamento) + '</p>';
      return '<article class="mod-card"><div class="mod-head"><b>' + esc(schoolNames[x.school_id] || 'Scuola ' + x.school_id) + '</b>' +
        '<span class="muted small">' + esc(RELATION[x.relation] || '') + ' · ' + esc(UTY.formatDate(x.created_at)) + (x.status === 'hidden' ? ' · <b>nascosta dopo ' + esc(x.report_count) + ' segnalazioni</b>' : '') + '</span></div>' +
        (x.moderation_flags && x.moderation_flags.length ? '<div>' + flags(x.moderation_flags) + '</div>' : '<div class="muted small">Nessun segnale automatico</div>') +
        body + actions('review', x.id) + '</article>';
    }).join('') : '<p class="muted">Nessuna recensione in coda. 🎉</p>';
    bindActions(box, loadReviews);
  }

  async function loadPhotos() {
    var box = $('q-photos');
    var r = await sb.from('school_photos_problems').select('id, school_id, storage_path, didascalia, status, reports, created_at').in('status', ['pending', 'hidden']).order('created_at', { ascending: true }).limit(40);
    var rows = r.data || [];
    $('c-photos').textContent = rows.length;
    await names(rows.map(function (x) { return x.school_id; }));
    var urls = {};
    if (rows.length) {
      var s = await sb.storage.from('school-photos-problems').createSignedUrls(rows.map(function (x) { return x.storage_path; }), 600);
      (s.data || []).forEach(function (u) { urls[u.path] = u.signedUrl; });
    }
    box.innerHTML = rows.length ? rows.map(function (x) {
      return '<article class="mod-card mod-photo"><img src="' + esc(urls[x.storage_path] || '') + '" alt="Foto da moderare" loading="lazy">' +
        '<div><div class="mod-head"><b>' + esc(schoolNames[x.school_id] || '') + '</b><span class="muted small">' + esc(UTY.formatDate(x.created_at)) + '</span></div>' +
        '<p class="mod-text">' + esc(x.didascalia || '(nessuna descrizione)') + '</p>' +
        '<p class="muted small">Controlla: niente persone riconoscibili, documenti o nomi.</p>' + actions('photo', x.id) + '</div></article>';
    }).join('') : '<p class="muted">Nessuna foto in coda.</p>';
    bindActions(box, loadPhotos);
  }

  async function loadResponses() {
    var box = $('q-responses');
    var r = await sb.from('school_responses').select('id, review_id, body, status, moderation_flags, created_at').in('status', ['pending', 'hidden']).limit(40);
    var rows = r.data || [];
    $('c-responses').textContent = rows.length;
    box.innerHTML = rows.length ? rows.map(function (x) {
      return '<article class="mod-card"><div class="mod-head"><b>Risposta di una scuola</b><span class="muted small">' + esc(UTY.formatDate(x.created_at)) + '</span></div>' +
        '<div>' + flags(x.moderation_flags) + '</div><p class="mod-text">' + esc(x.body) + '</p>' + actions('response', x.id) + '</article>';
    }).join('') : '<p class="muted">Nessuna risposta in coda.</p>';
    bindActions(box, loadResponses);
  }

  async function loadMembers() {
    var box = $('q-members');
    var r = await sb.from('school_members').select('*').eq('status', 'pending').order('created_at', { ascending: true });
    var rows = r.data || [];
    $('c-members').textContent = rows.length;
    await names(rows.map(function (x) { return x.school_id; }));
    box.innerHTML = rows.length ? rows.map(function (x) {
      return '<article class="mod-card"><div class="mod-head"><b>' + esc(schoolNames[x.school_id] || x.school_id) + '</b><span class="muted small">' + esc(UTY.formatDate(x.created_at)) + '</span></div>' +
        '<p>Ruolo: <b>' + esc(x.role_title) + '</b><br>Email: <b>' + esc(x.contact_email) + '</b></p>' + (x.note ? '<p class="mod-text">' + esc(x.note) + '</p>' : '') +
        '<p class="muted small">Prima di approvare: verifica che l\'email appartenga al dominio della scuola (es. @istruzione.it o il dominio del sito ufficiale) e manda un\'email di conferma.</p>' +
        actions('member', x.id) + '</article>';
    }).join('') : '<p class="muted">Nessuna richiesta.</p>';
    bindActions(box, loadMembers);
  }

  async function start() {
    var s = await sb.auth.getSession();
    if (!s.data.session) { $('mod-gate').innerHTML = 'Accedi con un account moderatore. <a class="link" href="login.html?next=moderazione.html">Accedi</a>'; return; }
    var role = await sb.from('profiles').select('role').eq('id', s.data.session.user.id).maybeSingle();
    if (!role.data || ['moderator', 'admin'].indexOf(role.data.role) === -1) { $('mod-gate').textContent = 'Questa pagina è riservata ai moderatori.'; return; }
    $('mod-gate').hidden = true; $('mod-panel').hidden = false;
    document.querySelectorAll('.mod-tabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.mod-tabs button').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
        document.querySelectorAll('.mod-queue').forEach(function (q) { q.hidden = q.id !== b.getAttribute('aria-controls'); });
      });
    });
    loadReviews(); loadPhotos(); loadResponses(); loadMembers();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
