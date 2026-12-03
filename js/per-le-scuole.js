/* Pagina "Per le scuole": modulo di contatto → tabella b2b_requests.
   Il database accetta solo inserimenti (RLS): nessuno può leggere le
   richieste tranne moderatori e admin. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  function setError(input, on) {
    var field = input.closest('.field') || input.closest('.check');
    if (field) field.classList.toggle('has-error', on);
  }

  function toast(msg, type) {
    if (window.UTY && UTY.toast) UTY.toast(msg, type); else alert(msg);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var form = $('school-form');
    if (!form) return;

    // ?tipo=account_classe preseleziona la richiesta
    try {
      var tipo = new URLSearchParams(location.search).get('tipo');
      if (tipo && form.plan_type.querySelector('option[value="' + tipo.replace(/[^a-z_]/g, '') + '"]')) form.plan_type.value = tipo;
    } catch (e) { /* URL non valido: si ignora */ }

    form.addEventListener('input', function (e) { if (e.target.matches('.input, input[type=checkbox]')) setError(e.target, false); });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = function (n) { return (form[n].value || '').trim(); };
      var ok = true;
      [['company_name', 3], ['address', 2], ['contact_name', 2]].forEach(function (p) {
        var bad = v(p[0]).length < p[1];
        setError(form[p[0]], bad); if (bad) ok = false;
      });
      var emailBad = !EMAIL_RE.test(v('contact_email'));
      setError(form.contact_email, emailBad); if (emailBad) ok = false;
      var consent = $('sf-consent');
      setError(consent, !consent.checked); if (!consent.checked) ok = false;
      if (!ok) { var first = form.querySelector('.has-error input, .has-error select'); if (first) first.focus(); return; }

      var btn = $('sf-submit');
      // campo trappola per i bot: se compilato fingiamo il successo
      if (v('website')) { done(); return; }
      if (!window.supabaseClient) { toast('Servizio non disponibile. Scrivici a info.uptoyou.team@gmail.com', 'error'); return; }

      btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
      try {
        var r = await supabaseClient.from('b2b_requests').insert({
          company_name: v('company_name'),
          address: v('address'),
          company_type: form.company_type.value,
          plan_type: form.plan_type.value,
          contact_name: v('contact_name'),
          contact_email: v('contact_email'),
          additional_notes: v('additional_notes') || null
        });
        if (r.error) throw r.error;
        done();
      } catch (err) {
        toast('Invio non riuscito. Riprova o scrivici a info.uptoyou.team@gmail.com', 'error');
        btn.removeAttribute('aria-busy'); btn.disabled = false;
      }
    });

    function done() {
      form.innerHTML = '<div class="ps-done" role="status"><h3>Richiesta inviata</h3>' +
        '<p>Grazie! Vi rispondiamo all\'indirizzo indicato appena possibile.</p></div>';
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
})();
