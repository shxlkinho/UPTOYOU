/**
 * "Scuole in zona": scegli il comune e l'indirizzo, la pagina dice se c'è
 * e in quale istituto.
 *
 * Dati raccolti a dicembre 2026 da: portale orientamento del Centro Studi
 * Bruno Ciari (Empolese Valdelsa), offerte formative 2026/27 delle scuole,
 * anagrafe scuole del Ministero. Per aggiornare basta modificare SCUOLE.
 *   - id:  id della scuola nella tabella "schools" di Supabase (pagina scuola.html?id=…), null se manca
 *   - ind: slug degli indirizzi, uguali ai file in /indirizzi
 */
(function () {
  'use strict';

  var INDIRIZZI = [
    { g: 'Licei', items: [
      ['liceo_classico', 'Liceo classico'],
      ['liceo_scientifico', 'Liceo scientifico'],
      ['liceo_scienze_applicate', 'Liceo scientifico – scienze applicate'],
      ['liceo_sportivo', 'Liceo scientifico sportivo'],
      ['liceo_linguistico', 'Liceo linguistico'],
      ['liceo_scienze_umane', 'Liceo delle scienze umane'],
      ['liceo_economico_sociale', 'Liceo economico-sociale'],
      ['liceo_artistico', 'Liceo artistico'],
      ['liceo_musicale', 'Liceo musicale e coreutico']
    ] },
    { g: 'Istituti tecnici', items: [
      ['tecnico_afm', 'Amministrazione, finanza e marketing'],
      ['tecnico_turismo', 'Turismo'],
      ['tecnico_informatica', 'Informatica e telecomunicazioni'],
      ['tecnico_elettronica', 'Elettronica ed elettrotecnica'],
      ['tecnico_meccanica', 'Meccanica, meccatronica ed energia'],
      ['tecnico_chimica', 'Chimica, materiali e biotecnologie'],
      ['tecnico_costruzione_ambiente', 'Costruzioni, ambiente e territorio (geometri)'],
      ['tecnico_agraria', 'Agraria, agroalimentare e agroindustria'],
      ['tecnico_moda', 'Sistema moda'],
      ['tecnico_grafica', 'Grafica e comunicazione'],
      ['tecnico_trasporti', 'Trasporti e logistica']
    ] },
    { g: 'Istituti professionali', items: [
      ['professionale_alberghiero', 'Alberghiero (enogastronomia e ospitalità)'],
      ['professionale_servizi_commerciali', 'Servizi commerciali'],
      ['professionale_arti_sanitarie', 'Servizi per la sanità e l\'assistenza sociale'],
      ['professionale_odontotecnico', 'Odontotecnico'],
      ['professionale_manutenzione', 'Manutenzione e assistenza tecnica'],
      ['professionale_made_in_italy', 'Industria e artigianato per il Made in Italy'],
      ['professionale_agricoltura', 'Agricoltura e sviluppo rurale'],
      ['professionale_servizi_culturali', 'Servizi culturali e dello spettacolo'],
      ['professionale_ottico', 'Ottico']
    ] }
  ];

  var COMUNI = ['Empoli', 'Fucecchio', 'Castelfiorentino', 'Poggibonsi', 'Colle di Val d\'Elsa'];

  var SCUOLE = [
    // ---- Empoli ----
    { nome: 'Liceo classico e linguistico "Virgilio"', ist: 'IIS Virgilio', comune: 'Empoli', via: 'Via Cavour 62', id: 909, sito: 'www.virgilioempoli.edu.it',
      ind: ['liceo_classico', 'liceo_linguistico'] },
    { nome: 'Liceo artistico "Virgilio"', ist: 'IIS Virgilio', comune: 'Empoli', via: 'Via Fucini 33', id: 855, sito: 'www.virgilioempoli.edu.it',
      ind: ['liceo_artistico'] },
    { nome: 'Liceo scientifico "Il Pontormo"', ist: 'ISIS Il Pontormo', comune: 'Empoli', via: 'Via Raffaello Sanzio 159', id: 799, sito: 'www.ilpontormoempoli.edu.it',
      ind: ['liceo_scientifico', 'liceo_scienze_applicate'] },
    { nome: 'Liceo delle scienze umane "Il Pontormo"', ist: 'ISIS Il Pontormo', comune: 'Empoli', via: 'Via Raffaello Sanzio 159', id: 6273, sito: 'www.ilpontormoempoli.edu.it',
      ind: ['liceo_scienze_umane', 'liceo_economico_sociale'] },
    { nome: 'Istituto tecnico "G. Ferraris"', ist: 'IIS Ferraris-Brunelleschi', comune: 'Empoli', via: 'Via Raffaello Sanzio 187', id: 2290, sito: 'www.ferraris.edu.it',
      ind: ['tecnico_chimica', 'tecnico_elettronica', 'tecnico_informatica'] },
    { nome: 'Istituto tecnico "F. Brunelleschi"', ist: 'IIS Ferraris-Brunelleschi', comune: 'Empoli', via: 'Via Giovanni da Empoli 25', id: 6274, sito: 'www.ferraris.edu.it',
      ind: ['tecnico_costruzione_ambiente', 'tecnico_moda'] },
    { nome: 'Istituto professionale "Ferraris-Brunelleschi"', ist: 'IIS Ferraris-Brunelleschi', comune: 'Empoli', via: 'Via Raffaello Sanzio 187', id: 4578, sito: 'www.ferraris.edu.it',
      ind: ['professionale_manutenzione'] },
    { nome: 'Istituto tecnico economico "E. Fermi"', ist: 'IIS Fermi-Da Vinci', comune: 'Empoli', via: 'Via Bonistallo 73', id: 1871, sito: 'www.issfermiempoli.edu.it',
      ind: ['tecnico_afm', 'tecnico_turismo'] },
    { nome: 'Istituto professionale "L. da Vinci"', ist: 'IIS Fermi-Da Vinci', comune: 'Empoli', via: 'Via Fabiani 6', id: 4163, sito: 'www.issfermiempoli.edu.it',
      ind: ['professionale_arti_sanitarie', 'professionale_odontotecnico'] },
    { nome: 'Liceo "SS. Annunziata"', ist: 'Scuola paritaria', comune: 'Empoli', via: 'Via Chiara 76', id: 6276, paritaria: true,
      ind: ['liceo_linguistico', 'liceo_scienze_umane'] },
    { nome: 'Liceo scientifico "Calasanzio"', ist: 'Scuola paritaria', comune: 'Empoli', via: 'Via Carrucci 23', id: 6279, paritaria: true,
      ind: ['liceo_scientifico', 'liceo_scienze_applicate'] },

    // ---- Fucecchio ----
    { nome: 'Liceo "A. Checchi"', ist: 'IIS A. Checchi', comune: 'Fucecchio', via: 'Via Padre V. Checchi', id: 1463, sito: 'www.istitutochecchi.it',
      ind: ['liceo_scientifico', 'liceo_scienze_applicate', 'liceo_sportivo', 'liceo_linguistico'] },
    { nome: 'Istituto tecnico "A. Checchi"', ist: 'IIS A. Checchi', comune: 'Fucecchio', via: 'Viale Gramsci 7', id: 3328, sito: 'www.istitutochecchi.it',
      ind: ['tecnico_afm', 'tecnico_moda'], nota: 'AFM con articolazione Relazioni internazionali per il marketing; Moda con indirizzo calzature' },
    { nome: 'Istituto professionale "A. Checchi"', ist: 'IIS A. Checchi', comune: 'Fucecchio', via: 'Viale Gramsci 7', id: 5561, sito: 'www.istitutochecchi.it',
      ind: ['professionale_manutenzione', 'professionale_made_in_italy'] },

    // ---- Castelfiorentino ----
    { nome: 'Istituto "F. Enriques"', ist: 'ISISS F. Enriques', comune: 'Castelfiorentino', via: 'Viale Duca d\'Aosta 65', id: 1383, sito: 'www.isisenriques.edu.it',
      ind: ['liceo_scientifico', 'tecnico_afm', 'tecnico_agraria', 'professionale_servizi_commerciali', 'professionale_alberghiero'],
      nota: 'Liceo, tecnico e professionale nello stesso polo' },

    // ---- Poggibonsi ----
    { nome: 'Istituto tecnico "G. Roncalli"', ist: 'IIS Roncalli', comune: 'Poggibonsi', via: 'Via Senese 230', id: 6275, sito: 'www.iisroncalli.edu.it',
      ind: ['tecnico_afm', 'tecnico_turismo', 'tecnico_costruzione_ambiente'] },
    { nome: 'Liceo e tecnico "T. Sarrocchi"', ist: 'IIS Roncalli', comune: 'Poggibonsi', via: 'Via Senese 230/A', id: 3920, sito: 'www.iisroncalli.edu.it',
      ind: ['liceo_scienze_applicate', 'tecnico_elettronica', 'tecnico_meccanica'] },

    // ---- Colle di Val d'Elsa ----
    { nome: 'Liceo "A. Volta"', ist: 'Liceo A. Volta', comune: 'Colle di Val d\'Elsa', via: 'Via dei Mille 10/12', id: 563, sito: 'www.liceoalessandrovolta.edu.it',
      ind: ['liceo_classico', 'liceo_scientifico', 'liceo_sportivo'] },
    { nome: 'Liceo "S. Giovanni Bosco"', ist: 'IIS S. Giovanni Bosco', comune: 'Colle di Val d\'Elsa', via: 'Viale dei Mille 12/A', id: 6352, sito: 'www.sangiovanniboscocennini.edu.it',
      ind: ['liceo_linguistico', 'liceo_scienze_umane', 'liceo_economico_sociale'], nota: 'Il linguistico ha anche il percorso EsaBac (doppio diploma italiano-francese)' },
    { nome: 'Istituto professionale "C. Cennini"', ist: 'IIS S. Giovanni Bosco', comune: 'Colle di Val d\'Elsa', via: 'Viale dei Mille 12/A', id: 5262, sito: 'www.sangiovanniboscocennini.edu.it',
      ind: ['professionale_made_in_italy', 'professionale_manutenzione'] },
    { nome: 'Istituto alberghiero di Colle', ist: 'IIS B. Ricasoli (Siena)', comune: 'Colle di Val d\'Elsa', via: 'Viale dei Mille 10', id: 6173, sito: 'www.iisricasoli.edu.it',
      ind: ['professionale_alberghiero'] }
  ];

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
