/**
 * "Scuole in zona": scegli il comune e l'indirizzo, la pagina dice se c'è
 * e in quale istituto. I dati sono in js/scuole-zona.js.
 */
(function () {
  'use strict';

  var Z = window.UTYZona;
  if (!Z) return;
  var INDIRIZZI = Z.INDIRIZZI, COMUNI = Z.COMUNI, SCUOLE = Z.SCUOLE;

  var esc = (window.UTY && UTY.esc) ? UTY.esc : function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  var $ = function (id) { return document.getElementById(id); };

  var NOMI = {};
  INDIRIZZI.forEach(function (g) { g.items.forEach(function (it) { NOMI[it[0]] = it[1]; }); });

  function conIndirizzo(slug) { return SCUOLE.filter(function (s) { return s.ind.indexOf(slug) !== -1; }); }

  function mapsUrl(s) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.via + ', ' + s.comune); }

  function card(s, slug) {
    var altri = s.ind.filter(function (x) { return x !== slug; }).map(function (x) { return NOMI[x]; });
    var html = '<article class="ts-card">' +
      '<div class="ts-card-head"><h3>' + esc(s.nome) + '</h3>' +
      '<span class="ts-tag">' + esc(s.comune) + '</span>' + (s.paritaria ? '<span class="ts-tag ts-tag--par">Paritaria</span>' : '') + '</div>' +
      '<p class="ts-meta">' + esc(s.ist) + ' · <a href="' + esc(mapsUrl(s)) + '" target="_blank" rel="noopener">' + esc(s.via) + '</a></p>';
    if (s.nota) html += '<p class="ts-meta">' + esc(s.nota) + '</p>';
    if (altri.length) html += '<p class="ts-also">Qui trovi anche: ' + esc(altri.join(', ')) + '</p>';
    html += '<div class="ts-links">';
    if (s.id) html += '<a href="scuola.html?id=' + encodeURIComponent(s.id) + '">Recensioni e foto →</a>';
    if (s.sito) html += '<a href="https://' + esc(s.sito) + '" target="_blank" rel="noopener">Sito della scuola ↗</a>';
    html += '</div></article>';
    return html;
  }

  function render() {
    var comune = $('ts-comune').value, slug = $('ts-indirizzo').value, out = $('ts-out');
    try {
      var p = new URLSearchParams();
      if (slug) p.set('indirizzo', slug);
      if (comune) p.set('comune', comune);
      history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
    } catch (e) { /* niente */ }

    if (!slug) { out.innerHTML = '<p class="ts-hint">Scegli un indirizzo per vedere dove si studia.</p>'; return; }

    var nome = '«' + NOMI[slug] + '»', tutte = conIndirizzo(slug);
    var scheda = '<p class="ts-scheda"><a href="indirizzi/' + esc(slug) + '.html">Cosa si studia in questo indirizzo →</a></p>';

    if (!comune) {
      if (!tutte.length) {
        out.innerHTML = '<div class="ts-answer ts-no"><strong>No</strong>, nella zona l\'indirizzo ' + esc(nome) + ' non c\'è.</div>' +
          '<p class="ts-hint">Le scuole più vicine con questo indirizzo sono probabilmente a Firenze, Siena o Pisa.</p>' + scheda;
        return;
      }
      out.innerHTML = '<div class="ts-answer ts-yes"><strong>Sì</strong>, l\'indirizzo ' + esc(nome) + ' c\'è in ' + tutte.length + (tutte.length === 1 ? ' scuola' : ' scuole') + ' della zona.</div>' +
        tutte.map(function (s) { return card(s, slug); }).join('') + scheda;
      return;
    }

    var qui = tutte.filter(function (s) { return s.comune === comune; });
    if (qui.length) {
      out.innerHTML = '<div class="ts-answer ts-yes"><strong>Sì</strong>, a ' + esc(comune) + ' c\'è l\'indirizzo ' + esc(nome) + '.</div>' +
        qui.map(function (s) { return card(s, slug); }).join('') + scheda;
      return;
    }
    var altrove = tutte;
    out.innerHTML = '<div class="ts-answer ts-no"><strong>No</strong>, a ' + esc(comune) + ' l\'indirizzo ' + esc(nome) + ' non c\'è.</div>' +
      (altrove.length
        ? '<p class="ts-sub">Lo trovi qui vicino:</p>' + altrove.map(function (s) { return card(s, slug); }).join('')
        : '<p class="ts-hint">Non c\'è nemmeno negli altri comuni della zona: le scuole più vicine sono probabilmente a Firenze, Siena o Pisa.</p>') + scheda;
  }

  function init() {
    var selC = $('ts-comune'), selI = $('ts-indirizzo');
    selC.innerHTML = '<option value="">Tutta la zona</option>' + COMUNI.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
    selI.innerHTML = '<option value="">Scegli l\'indirizzo</option>' + INDIRIZZI.map(function (g) {
      return '<optgroup label="' + esc(g.g) + '">' + g.items.map(function (it) {
        var n = conIndirizzo(it[0]).length;
        return '<option value="' + esc(it[0]) + '">' + esc(it[1]) + (n ? '' : ' (non in zona)') + '</option>';
      }).join('') + '</optgroup>';
    }).join('');

    var p = new URLSearchParams(location.search);
    if (p.get('indirizzo') && NOMI[p.get('indirizzo')]) selI.value = p.get('indirizzo');
    if (p.get('comune') && COMUNI.indexOf(p.get('comune')) !== -1) selC.value = p.get('comune');

    selC.addEventListener('change', render);
    selI.addEventListener('change', render);
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
