/**
 * Pagina scuola: dati, foto ufficiali, segnalazioni con foto, recensioni
 * guidate, risposte della scuola, segnalazioni e richiesta di verifica.
 *
 * Sicurezza: tutto ciò che arriva dal database passa da UTY.esc() o
 * textContent. Le regole vere (chi può scrivere cosa, stato di
 * moderazione, limiti) sono applicate dal database: vedi supabase/migrations.
 */
(function () {
  'use strict';
  var sb = window.supabaseClient;
  var esc = UTY.esc;
  var schoolId = new URLSearchParams(location.search).get('id');
  var state = { user: null, isMember: false, school: null, official: [], fotoIndex: 0, reportTarget: null };

  var RATINGS = [
    ['r_didattica', 'Didattica'],
    ['r_strutture', 'Strutture e laboratori'],
    ['r_organizzazione', 'Organizzazione'],
    ['r_clima', 'Clima e inclusione'],
    ['r_orientamento', 'Orientamento e attività']
  ];
  var RELATION = { studente: 'Studente', ex_studente: 'Ex studente', genitore: 'Genitore' };
  var NAME_RE = /(^|[^A-Za-zÀ-ÿ])(prof(essor(e|essa)?)?|docente|maestr[ao]|insegnante|preside|dirigente|bidell[ao])\.?\s+[A-ZÀ-Ý][a-zà-ÿ]+/i;

  function $(id) { return document.getElementById(id); }

  /** Messaggio leggibile dagli errori del database (UTY_xxx: testo) */
  function dbError(err, fallback) {
    var m = (err && err.message) || '';
    var i = m.indexOf('UTY_');
    if (i > -1) { var c = m.indexOf(':', i); return c > -1 ? m.slice(c + 1).trim() : m; }
    if (/duplicate key|school_reviews_one_per_author/.test(m)) return 'Hai già recensito questa scuola.';
    if (/row-level security|permission denied/.test(m)) return 'Non hai i permessi per questa operazione.';
    if (/fetch|network/i.test(m)) return 'Connessione assente. Riprova.';
    return fallback || 'Si è verificato un errore. Riprova.';
  }

  function stars(n) {
    var v = Math.round(Number(n) || 0);
    return '<span class="stars" aria-hidden="true">' + '★'.repeat(v) + '<span class="off">' + '★'.repeat(5 - v) + '</span></span>';
  }

  function loginLink(text) {
    return '<a class="link" href="login.html?next=' + encodeURIComponent('scuola.html?id=' + schoolId) + '">' + esc(text) + '</a>';
  }

  // ---------------------------------------------------------------- scuola
  function genericPhoto() { return 'img/placeholder-scuola.svg'; }

  async function loadSchool() {
    var r = await sb.from('schools').select('*').eq('id', schoolId).maybeSingle();
    if (r.error || !r.data) {
      $('school-name').textContent = 'Scuola non trovata';
      $('school-type').textContent = '';
      return null;
    }
    var s = r.data;
    state.school = s;
    var nome = s.DENOMINAZIONESCUOLA || 'Scuola';
    var tipo = s.DESCRIZIONETIPOLOGIAGRADOISTRUZIONESCUOLA || '';
    var indirizzo = [s.INDIRIZZOSCUOLA, s.DESCRIZIONECOMUNE].filter(Boolean).join(', ');
    document.title = nome + ' · UpToYou';
    $('school-name').textContent = nome;
    $('school-type').textContent = tipo;
    $('display-address').textContent = indirizzo || '—';
    $('maps-url').href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(nome + ' ' + indirizzo);
    $('info-type').textContent = tipo || '—';
    $('info-city').textContent = s.DESCRIZIONECOMUNE || '—';
    $('info-code').textContent = s.CODICESCUOLA || '—';
    $('school-email').textContent = 'Email: ' + (s.INDIRIZZOEMAILSCUOLA || 'non disponibile');
    var site = s.SITOWEBSCUOLA ? UTY.safeUrl(/^https?:/i.test(s.SITOWEBSCUOLA) ? s.SITOWEBSCUOLA : 'https://' + s.SITOWEBSCUOLA, '') : '';
    if (site) {
      var a = UTY.el('a', { href: site, target: '_blank', rel: 'noopener noreferrer', class: 'btn', text: 'Sito ufficiale ↗' });
      $('school-website-container').appendChild(a);
    }
    return s;
  }

  async function loadVerification() {
    var r = await sb.rpc('is_school_verified', { p_school: String(schoolId) });
    $('verified-badge').hidden = !(r.data === true);
    if (state.user) {
      var m = await sb.from('school_members').select('status').eq('school_id', schoolId).eq('user_id', state.user.id).maybeSingle();
      state.memberStatus = m.data ? m.data.status : null;
      state.isMember = state.memberStatus === 'approved';
    }
    renderClaim();
  }

  function renderClaim() {
    var c = $('claim-container');
    if (!state.user) { c.innerHTML = '<p class="muted small">Lavori in questa scuola? ' + loginLink('Accedi') + ' per richiedere il profilo verificato.</p>'; return; }
    if (state.memberStatus === 'approved') { c.innerHTML = '<span class="badge badge--success">Sei referente verificato di questa scuola</span>'; return; }
    if (state.memberStatus === 'pending') { c.innerHTML = '<span class="badge badge--muted">Richiesta di verifica in corso</span>'; return; }
    if (state.memberStatus === 'rejected' || state.memberStatus === 'revoked') { c.innerHTML = '<p class="muted small">La richiesta di verifica non è stata approvata. Per chiarimenti scrivi a info.uptoyou.team@gmail.com.</p>'; return; }
    c.innerHTML = '<button type="button" class="link" id="open-claim">Lavori in questa scuola? Richiedi il profilo verificato</button>';
    $('open-claim').addEventListener('click', function () { $('claim-form-wrap').hidden = false; $('claim-role').focus(); });
  }

  function initClaimForm() {
    var form = $('claim-form');
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var role = $('claim-role').value.trim(), email = $('claim-email').value.trim(), note = $('claim-note').value.trim();
      var st = $('claim-status');
      if (role.length < 3) { st.textContent = 'Indica il tuo ruolo.'; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { st.textContent = 'Inserisci un\'email valida.'; return; }
      st.textContent = 'Invio…';
      var r = await sb.from('school_members').insert({ school_id: schoolId, role_title: role, contact_email: email, note: note || null });
      if (r.error) { st.textContent = dbError(r.error); return; }
      st.textContent = '';
      $('claim-form-wrap').hidden = true;
      state.memberStatus = 'pending';
      renderClaim();
      UTY.toast('Richiesta inviata. Ti contatteremo all\'email indicata.', 'success');
    });
  }

  // ---------------------------------------------------------------- foto ufficiali
  function officialUrl(f) {
    if (f.storage_path) return sb.storage.from('school-photos-official').getPublicUrl(f.storage_path).data.publicUrl;
    return UTY.safeUrl(f.url, '');
  }

  async function loadOfficialPhotos() {
    var r = await sb.from('school_photos_official').select('id, storage_path, url, ordine, status')
      .eq('school_id', schoolId).eq('status', 'approved').order('ordine', { ascending: true }).limit(5);
    state.official = r.data || [];
    var img = $('school-image');
    var dots = $('foto-dots');
    dots.innerHTML = '';
    if (!state.official.length) {
      img.src = genericPhoto();
      img.alt = 'Immagine indicativa: non sono ancora disponibili foto ufficiali di questa scuola';
      $('generic-badge').hidden = false;
      $('official-badge').hidden = true;
    } else {
      $('official-badge').hidden = false;
      $('generic-badge').hidden = true;
      state.official.forEach(function (_, i) {
        var d = UTY.el('button', { type: 'button', class: 'dot' + (i === 0 ? ' active' : ''), role: 'tab', 'aria-label': 'Foto ' + (i + 1), onclick: function () { showPhoto(i); } });
        dots.appendChild(d);
      });
      showPhoto(0);
    }
    var multi = state.official.length > 1;
    $('prev-btn').hidden = !multi; $('next-btn').hidden = !multi;
    renderOfficialButton();
  }

  function showPhoto(i) {
    state.fotoIndex = (i + state.official.length) % state.official.length;
    var img = $('school-image');
    img.src = officialUrl(state.official[state.fotoIndex]);
    img.alt = 'Foto ufficiale ' + (state.fotoIndex + 1) + ' di ' + state.official.length + ' della scuola';
    document.querySelectorAll('#foto-dots .dot').forEach(function (d, k) {
      d.classList.toggle('active', k === state.fotoIndex);
      d.setAttribute('aria-selected', String(k === state.fotoIndex));
    });
  }

  function renderOfficialButton() {
    var c = $('upload-official-btn-container');
    c.innerHTML = '';
    if (!state.isMember) return;
    if (state.official.length >= 5) { c.innerHTML = '<span class="muted small">Limite di 5 foto ufficiali raggiunto</span>'; return; }
    c.appendChild(UTY.el('button', { type: 'button', class: 'btn', text: '+ Aggiungi foto ufficiale', onclick: function () { $('upload-official-form').hidden = false; } }));
  }

  /** Ridimensiona e ricodifica l'immagine: elimina EXIF/GPS e riduce il peso */
  function processImage(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error('Formato non supportato (usa JPG, PNG o WebP).'));
      if (file.size > 15 * 1024 * 1024) return reject(new Error('File troppo grande.'));
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('Impossibile elaborare la foto.')); }, 'image/jpeg', quality);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Immagine non leggibile.')); };
      img.src = url;
    });
  }

  function bindUploadForm(opts) {
    var form = $(opts.form), input = $(opts.input), btn = $(opts.button), status = $(opts.status);
    var preview = form.querySelector('.preview-box'), pimg = preview.querySelector('img');
    var blob = null;
    input.addEventListener('change', async function () {
      var f = input.files[0];
      if (!f) return;
      status.textContent = 'Elaborazione…';
      try {
        blob = await processImage(f, opts.maxSide, opts.quality);
        pimg.src = URL.createObjectURL(blob);
        preview.hidden = false;
        status.textContent = '';
        btn.disabled = !(opts.canSubmit ? opts.canSubmit() : true);
      } catch (err) { status.textContent = err.message; blob = null; btn.disabled = true; }
    });
    if (opts.watch) opts.watch.forEach(function (id) { $(id).addEventListener('change', function () { btn.disabled = !blob || !(opts.canSubmit ? opts.canSubmit() : true); }); });
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!blob || !state.user) return;
      btn.disabled = true;
      status.textContent = 'Caricamento…';
      var path = state.user.id + '/' + schoolId + '/' + Date.now() + '.jpg';
      try {
        var up = await sb.storage.from(opts.bucket).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
        if (up.error) throw up.error;
        var row = Object.assign({ school_id: schoolId, storage_path: path }, opts.extraRow ? opts.extraRow() : {});
        var ins = await sb.from(opts.table).insert(row);
        if (ins.error) { await sb.storage.from(opts.bucket).remove([path]); throw ins.error; }
        status.textContent = '';
        form.reset(); preview.hidden = true; blob = null; form.hidden = true;
        UTY.toast(opts.successMessage, 'success');
        opts.after();
      } catch (err) {
        status.textContent = dbError(err, 'Caricamento non riuscito. Riprova.');
        btn.disabled = false;
      }
    });
  }

  // ---------------------------------------------------------------- segnalazioni foto
  async function loadProblems() {
    var grid = $('problems-grid');
    var r = await sb.from('school_photos_problems').select('id, storage_path, didascalia, status, user_id, created_at')
      .eq('school_id', schoolId).in('status', ['approved', 'pending']).order('created_at', { ascending: false }).limit(24);
    var rows = r.data || [];
    if (!rows.length) {
      grid.innerHTML = '<p class="muted">Nessuna segnalazione pubblicata.</p>';
    } else {
      var signed = await sb.storage.from('school-photos-problems').createSignedUrls(rows.map(function (x) { return x.storage_path; }), 3600);
      var urls = {};
      (signed.data || []).forEach(function (s) { if (s.signedUrl) urls[s.path] = s.signedUrl; });
      grid.innerHTML = '';
      rows.forEach(function (f) {
        var src = urls[f.storage_path];
        if (!src) return;
        var fig = UTY.el('figure', { class: 'problem-thumb' + (f.status === 'pending' ? ' is-pending' : '') });
        var btnImg = UTY.el('button', { type: 'button', class: 'thumb-btn', 'aria-label': 'Ingrandisci: ' + (f.didascalia || 'segnalazione'), onclick: function () { openLightbox(src, f.didascalia); } },
          [UTY.el('img', { src: src, alt: f.didascalia || 'Foto di una segnalazione', loading: 'lazy', decoding: 'async' })]);
        fig.appendChild(btnImg);
        if (f.didascalia) fig.appendChild(UTY.el('figcaption', { text: f.didascalia }));
        if (f.status === 'pending') fig.appendChild(UTY.el('span', { class: 'badge badge--muted pending-tag', text: 'In verifica: la vedi solo tu' }));
        else fig.appendChild(UTY.el('button', { type: 'button', class: 'report-btn', 'aria-label': 'Segnala questa foto', title: 'Segnala', text: '⚑', onclick: function () { openReport('photo', f.id); } }));
        grid.appendChild(fig);
      });
      if (!grid.children.length) grid.innerHTML = '<p class="muted">Nessuna segnalazione pubblicata.</p>';
    }
    var c = $('upload-problem-btn-container');
    c.innerHTML = state.user
      ? ''
      : '<span class="small">' + loginLink('Accedi per segnalare un problema') + '</span>';
    if (state.user) c.appendChild(UTY.el('button', { type: 'button', class: 'btn', text: '⚠️ Segnala un problema', onclick: function () { $('upload-problem-form').hidden = false; } }));
  }

  function openLightbox(src, caption) {
    var overlay = UTY.el('div', { class: 'lightbox-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Foto ingrandita', tabindex: '-1' }, [
      UTY.el('img', { src: src, alt: caption || 'Foto della segnalazione' }),
      caption ? UTY.el('p', { class: 'lightbox-caption', text: caption }) : null,
      UTY.el('button', { type: 'button', class: 'lightbox-close', 'aria-label': 'Chiudi', text: '×' })
    ]);
    function close() { overlay.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    overlay.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    overlay.focus();
  }

  // ---------------------------------------------------------------- recensioni
  async function loadRating() {
    var r = await sb.from('public_school_rating').select('*').eq('school_id', String(schoolId)).maybeSingle();
    var sum = $('rating-summary'), br = $('rating-breakdown');
    var d = r.data;
    if (!d || !d.n_recensioni) { sum.innerHTML = '<span class="muted">Ancora nessuna recensione</span>'; br.innerHTML = ''; return; }
    sum.innerHTML = '<strong class="big">' + esc(d.media) + '</strong><span class="muted">/5</span> ' + stars(d.media) +
      '<span class="muted small"> · ' + esc(d.n_recensioni) + (d.n_recensioni === 1 ? ' recensione' : ' recensioni') + '</span>' +
      (d.perc_consigliata !== null && d.perc_consigliata !== undefined ? '<span class="badge">' + esc(d.perc_consigliata) + '% la consiglia</span>' : '');
    var keys = [['didattica', 'Didattica'], ['strutture', 'Strutture'], ['organizzazione', 'Organizzazione'], ['clima', 'Clima'], ['orientamento', 'Orientamento']];
    br.innerHTML = keys.filter(function (k) { return d[k[0]] !== null; }).map(function (k) {
      var pct = Math.round((Number(d[k[0]]) / 5) * 100);
      return '<div class="bar-row"><span>' + k[1] + '</span><span class="bar" role="img" aria-label="' + k[1] + ' ' + esc(d[k[0]]) + ' su 5"><span style="width:' + pct + '%"></span></span><b>' + esc(d[k[0]]) + '</b></div>';
    }).join('');
  }

  function reviewCard(r) {
    var years = r.school_year_from ? ' · ' + esc(r.school_year_from) + (r.school_year_to ? '–' + esc(r.school_year_to) : '') : '';
    var head = '<div class="rev-head"><div><strong>' + esc(RELATION[r.relation] || 'Utente') + '</strong><span class="muted small">' + years +
      (r.indirizzo ? ' · ' + esc(r.indirizzo) : '') + ' · ' + esc(UTY.formatDate(r.created_at)) + '</span></div>' +
      '<div class="rev-score">' + stars(r.voto) + '<b>' + esc(r.voto) + '</b></div></div>';
    var body;
    if (r.is_legacy) {
      body = '<p class="rev-legacy-tag">Recensione pubblicata prima del nuovo sistema · autore non verificato</p><p class="rev-text">' + esc(r.legacy_text) + '</p>';
    } else {
      body = '<div class="rev-cols"><div><h4>👍 Cosa funziona</h4><p class="rev-text">' + esc(r.pro) + '</p></div>' +
             '<div><h4>👎 Da migliorare</h4><p class="rev-text">' + esc(r.contro) + '</p></div></div>' +
             (r.consiglio ? '<p class="rev-tip"><b>Consiglio:</b> ' + esc(r.consiglio) + '</p>' : '') +
             '<div class="rev-mini">' + RATINGS.map(function (k) { return '<span>' + k[1] + ' <b>' + esc(r[k[0]]) + '</b></span>'; }).join('') + '</div>' +
             (r.consigliata === true ? '<span class="badge badge--success">La consiglia</span>' : r.consigliata === false ? '<span class="badge badge--muted">Non la consiglia</span>' : '');
    }
    var reply = r.risposta_scuola
      ? '<div class="rev-reply"><div class="small"><b>Risposta della scuola</b> <span class="badge badge--success">verificata</span> <span class="muted">' + esc(UTY.formatDate(r.risposta_data)) + '</span></div><p>' + esc(r.risposta_scuola) + '</p></div>'
      : '';
    var actions = '<div class="rev-actions">' +
      (state.user ? '<button type="button" class="link small" data-report="' + esc(r.id) + '">⚑ Segnala</button>' : '') +
      (state.isMember && !r.risposta_scuola && !r.is_legacy ? '<button type="button" class="link small" data-reply="' + esc(r.id) + '">Rispondi come scuola</button>' : '') +
      '</div>';
    return '<article class="review-card" id="rev-' + esc(r.id) + '">' + head + body + reply + actions + '</article>';
  }

  async function loadReviews() {
    var list = $('reviews-list');
    var r = await sb.from('public_school_reviews').select('*').eq('school_id', String(schoolId))
      .order('is_legacy', { ascending: true }).order('created_at', { ascending: false }).limit(100);
    if (r.error) { list.innerHTML = '<p class="muted">Impossibile caricare le recensioni.</p>'; return; }
    var rows = r.data || [];
    list.innerHTML = rows.length ? rows.map(reviewCard).join('') : '<p class="muted">Nessuna recensione pubblicata. Puoi essere il primo!</p>';
    list.querySelectorAll('[data-report]').forEach(function (b) { b.addEventListener('click', function () { openReport('review', b.getAttribute('data-report')); }); });
    list.querySelectorAll('[data-reply]').forEach(function (b) { b.addEventListener('click', function () { openReply(b.getAttribute('data-reply'), b); }); });
  }

  function openReply(reviewId, btn) {
    var card = $('rev-' + reviewId);
    if (card.querySelector('.reply-form')) return;
    var ta = UTY.el('textarea', { rows: '3', maxlength: '1000', 'aria-label': 'Risposta della scuola', placeholder: 'Rispondi in modo rispettoso, senza nominare persone.' });
    var st = UTY.el('p', { class: 'upload-status', role: 'status' });
    var form = UTY.el('form', { class: 'reply-form' }, [ta,
      UTY.el('div', { class: 'btn-row' }, [UTY.el('button', { type: 'submit', class: 'btn btn-primary-grad', text: 'Pubblica risposta' }),
        UTY.el('button', { type: 'button', class: 'btn', text: 'Annulla', onclick: function () { form.remove(); } })]), st]);
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var body = ta.value.trim();
      if (body.length < 10) { st.textContent = 'Scrivi almeno 10 caratteri.'; return; }
      var r = await sb.from('school_responses').insert({ review_id: reviewId, body: body }).select('status').single();
      if (r.error) { st.textContent = dbError(r.error); return; }
      UTY.toast(r.data.status === 'approved' ? 'Risposta pubblicata.' : 'Risposta inviata: sarà visibile dopo un controllo.', 'success');
      loadReviews();
    });
    card.appendChild(form);
    ta.focus();
  }

  async function renderReviewCta() {
    var cta = $('review-cta');
    if (!state.user) { cta.innerHTML = '<div class="note-box">' + loginLink('Accedi') + ' per scrivere una recensione guidata su questa scuola.</div>'; return; }
    var mineRes = await sb.rpc('my_school_review', { p_school: String(schoolId) });
    var mine = { data: (mineRes.data && mineRes.data[0]) || null };
    if (mine.data) {
      var msg = { pending: 'La tua recensione è in verifica: comparirà dopo il controllo di un moderatore.',
                  approved: 'Hai già recensito questa scuola. Grazie!',
                  rejected: 'La tua recensione non è stata pubblicata perché non rispetta le regole' + (mine.data.moderation_note ? ': ' : '.'),
                  hidden: 'La tua recensione è stata segnalata ed è in revisione.' }[mine.data.status] || '';
      cta.innerHTML = '<div class="note-box">' + esc(msg) + (mine.data.status === 'rejected' && mine.data.moderation_note ? esc(mine.data.moderation_note) : '') + '</div>';
      return;
    }
    cta.innerHTML = '';
    cta.appendChild(UTY.el('button', { type: 'button', class: 'btn btn-primary-grad', text: '✍️ Scrivi una recensione', onclick: function () { $('review-form').hidden = false; cta.hidden = true; $('review-form').querySelector('input').focus(); } }));
  }

  function initReviewForm() {
    var form = $('review-form');
    var y = new Date().getFullYear();
    ['year-from', 'year-to'].forEach(function (id) {
      var s = $(id);
      for (var i = y + 1; i >= y - 30; i--) s.appendChild(UTY.el('option', { value: String(i), text: String(i) }));
    });
    var box = $('rating-inputs');
    RATINGS.forEach(function (k) {
      var row = UTY.el('div', { class: 'rating-row', role: 'radiogroup', 'aria-label': k[1] });
      row.appendChild(UTY.el('span', { class: 'rating-label', text: k[1] }));
      var starsWrap = UTY.el('span', { class: 'star-input' });
      for (var v = 5; v >= 1; v--) {
        var id = k[0] + '-' + v;
        starsWrap.appendChild(UTY.el('input', { type: 'radio', name: k[0], value: String(v), id: id }));
        starsWrap.appendChild(UTY.el('label', { for: id, title: v + ' su 5', 'aria-label': v + ' su 5', text: '★' }));
      }
      row.appendChild(starsWrap);
      box.appendChild(row);
    });
    form.querySelectorAll('.counter').forEach(function (c) {
      var ta = $(c.getAttribute('data-for'));
      var upd = function () { c.textContent = ta.value.length + '/' + ta.maxLength; };
      ta.addEventListener('input', upd); upd();
    });
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var err = $('review-error'); err.textContent = '';
      var fd = new FormData(form);
      var data = {
        school_id: schoolId,
        relation: fd.get('relation'),
        school_year_from: $('year-from').value ? parseInt($('year-from').value, 10) : null,
        school_year_to: $('year-to').value ? parseInt($('year-to').value, 10) : null,
        indirizzo: $('rev-indirizzo').value.trim() || null,
        pro: $('rev-pro').value.trim(),
        contro: $('rev-contro').value.trim(),
        consiglio: $('rev-consiglio').value.trim() || null,
        consigliata: fd.get('consigliata') === null ? null : fd.get('consigliata') === 'true',
        declaration_accepted: $('rev-declaration').checked
      };
      RATINGS.forEach(function (k) { data[k[0]] = fd.get(k[0]) ? parseInt(fd.get(k[0]), 10) : null; });

      var problems = [];
      if (!data.relation) problems.push('indica il tuo rapporto con la scuola');
      if (RATINGS.some(function (k) { return !data[k[0]]; })) problems.push('dai un voto a tutte e 5 le voci');
      if (data.pro.length < 20) problems.push('scrivi almeno 20 caratteri su cosa funziona');
      if (data.contro.length < 20) problems.push('scrivi almeno 20 caratteri su cosa migliorare');
      if (data.school_year_from && data.school_year_to && data.school_year_to < data.school_year_from) problems.push('controlla gli anni di frequenza');
      if (!data.declaration_accepted) problems.push('conferma la dichiarazione');
      if (problems.length) { err.textContent = 'Per inviare: ' + problems.join(', ') + '.'; return; }
      var text = [data.pro, data.contro, data.consiglio].join(' ');
      if (NAME_RE.test(text)) { err.textContent = 'Sembra che tu abbia nominato un docente o un membro del personale. Togli il nome e riprova: le recensioni con persone identificabili vengono rifiutate.'; return; }
      if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(text) || /\b3\d{2}[\s.-]?\d{6,7}\b/.test(text)) { err.textContent = 'Togli email o numeri di telefono dal testo.'; return; }

      var btn = $('review-submit');
      btn.disabled = true; btn.setAttribute('aria-busy', 'true');
      var r = await sb.from('school_reviews').insert(data);
      btn.disabled = false; btn.removeAttribute('aria-busy');
      if (r.error) { err.textContent = dbError(r.error, 'Invio non riuscito. Riprova.'); return; }
      form.hidden = true; form.reset();
      $('review-cta').hidden = false;
      UTY.toast('Recensione inviata! Sarà pubblicata dopo la verifica.', 'success');
      renderReviewCta();
    });
  }

  // ---------------------------------------------------------------- segnalazioni contenuti
  function openReport(type, id) {
    if (!state.user) { location.href = 'login.html?next=' + encodeURIComponent('scuola.html?id=' + schoolId); return; }
    state.reportTarget = { type: type, id: String(id) };
    var dlg = $('report-dialog');
    $('report-form').reset();
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }

  function initReportDialog() {
    var dlg = $('report-dialog');
    dlg.addEventListener('close', async function () {
      if (dlg.returnValue !== 'send' || !state.reportTarget) return;
      var fd = new FormData($('report-form'));
      var reason = fd.get('reason');
      if (!reason) return;
      var r = await sb.rpc('report_content', { p_type: state.reportTarget.type, p_id: state.reportTarget.id, p_reason: reason, p_details: fd.get('details') || null });
      if (r.error) UTY.toast(dbError(r.error), 'error');
      else UTY.toast(r.data && r.data.already_reported ? 'Avevi già segnalato questo contenuto.' : 'Segnalazione inviata. Grazie!', 'success');
      state.reportTarget = null;
    });
  }

  // ---------------------------------------------------------------- avvio
  async function start() {
    if (!schoolId) { $('school-name').textContent = 'Scuola non specificata'; return; }
    if (!sb) { $('school-name').textContent = 'Servizio non disponibile'; return; }
    document.querySelectorAll('[data-close-form]').forEach(function (b) {
      b.addEventListener('click', function () { var f = b.closest('form'); f.reset(); f.hidden = true; var w = f.closest('#claim-form-wrap'); if (w) w.hidden = true; var p = f.querySelector('.preview-box'); if (p) p.hidden = true; if (f.id === 'review-form') $('review-cta').hidden = false; });
    });
    $('prev-btn').addEventListener('click', function () { showPhoto(state.fotoIndex - 1); });
    $('next-btn').addEventListener('click', function () { showPhoto(state.fotoIndex + 1); });

    var s = await sb.auth.getSession();
    state.user = s.data.session ? s.data.session.user : null;

    initReviewForm();
    initReportDialog();
    initClaimForm();
    bindUploadForm({ form: 'upload-problem-form', input: 'problem-input', button: 'btn-problem-confirm', status: 'problem-upload-status',
      bucket: 'school-photos-problems', table: 'school_photos_problems', maxSide: 1280, quality: 0.72,
      canSubmit: function () { return $('problem-no-people').checked; }, watch: ['problem-no-people'],
      extraRow: function () { return { didascalia: $('problem-didascalia').value.trim() || null }; },
      successMessage: 'Segnalazione inviata: sarà visibile dopo la verifica.', after: loadProblems });
    bindUploadForm({ form: 'upload-official-form', input: 'official-input', button: 'btn-official-confirm', status: 'official-upload-status',
      bucket: 'school-photos-official', table: 'school_photos_official', maxSide: 1600, quality: 0.82,
      successMessage: 'Foto pubblicata.', after: loadOfficialPhotos });

    var school = await loadSchool();
    if (!school) return;
    await loadVerification();
    await Promise.all([loadOfficialPhotos(), loadProblems(), loadRating(), loadReviews(), renderReviewCta()]);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
