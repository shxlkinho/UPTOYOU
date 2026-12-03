/**
 * UpToYou · Motore del test di orientamento (v2)
 *
 * Come funziona
 * 1. Profilo: ~30 affermazioni valutate da 1 a 5 misurano 14 aree di interesse,
 *    la preferenza per teoria o laboratorio e l'intenzione di andare all'università.
 * 2. Ogni indirizzo ha un profilo (pesi 0–1 sulle aree, quota di pratica, propensione
 *    all'università). L'affinità combina: interesse per ciò che l'indirizzo richiede,
 *    compatibilità teoria/pratica, compatibilità con il dopo-diploma, penalità se una
 *    materia centrale dell'indirizzo non ti interessa.
 * 3. Domande mirate: tra gli indirizzi in testa il test sceglie le domande che li
 *    distinguono meglio (es. Scientifico vs Scienze applicate) e si ferma quando il
 *    primo posto è netto.
 * Tutto avviene nel browser: le risposte non vengono inviate a nessun server.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------ aree
  var DIMS = {
    MAT: 'matematica e logica', SCI: 'scienze sperimentali', NAT: 'natura e ambiente', TEC: 'informatica e digitale',
    MEC: 'meccanica, impianti e costruzioni', LET: 'lettura, scrittura e storia', CLA: 'latino e greco',
    LIN: 'lingue straniere', SOC: 'persone, psicologia ed educazione', ECO: 'economia, diritto e organizzazione',
    ART: 'arte e design', MUS: 'musica e danza', SPO: 'sport e corpo umano', HOS: 'cucina e accoglienza'
  };

  // ------------------------------------------------------------------ affermazioni (scala 1–5)
  // d = aree misurate (peso), r = punteggio invertito
  var ITEMS = [
    { id: 'm1', t: 'Risolvere un problema di matematica o di logica mi dà soddisfazione.', d: { MAT: 1 } },
    { id: 'm2', t: 'Con numeri, formule e grafici mi trovo a mio agio.', d: { MAT: 1 } },
    { id: 's1', t: 'Mi incuriosisce capire perché succedono i fenomeni fisici, chimici o biologici.', d: { SCI: 1 } },
    { id: 's2', t: 'Mi piacerebbe fare esperimenti in un laboratorio scientifico.', d: { SCI: 1 } },
    { id: 'n1', t: 'Sto bene all\'aria aperta, a contatto con piante, animali o mare.', d: { NAT: 1 } },
    { id: 'n2', t: 'Mi interessa da dove viene il cibo e come si protegge l\'ambiente.', d: { NAT: 1 } },
    { id: 't1', t: 'Passerei volentieri ore a programmare o a capire come funziona un\'app o un computer.', d: { TEC: 1 } },
    { id: 't2', t: 'Reti, sicurezza informatica e intelligenza artificiale mi incuriosiscono.', d: { TEC: 1 } },
    { id: 'k1', t: 'Mi piace smontare, costruire o riparare oggetti, motori o circuiti.', d: { MEC: 1 } },
    { id: 'k2', t: 'Mi interessa come vengono progettati macchinari, impianti o edifici.', d: { MEC: 1 } },
    { id: 'l1', t: 'Leggere libri e scrivere testi mi viene naturale.', d: { LET: 1 } },
    { id: 'l2', t: 'Mi appassionano la storia e le grandi domande della filosofia.', d: { LET: 1 } },
    { id: 'c1', t: 'L\'idea di studiare latino e greco antico mi incuriosisce.', d: { CLA: 1 } },
    { id: 'g1', t: 'Imparare lingue straniere e parlare con persone di altri paesi mi piace.', d: { LIN: 1 } },
    { id: 'g2', t: 'Mi vedo a lavorare o vivere all\'estero, almeno per un periodo.', d: { LIN: 1 } },
    { id: 'p1', t: 'Quando qualcuno ha un problema, mi viene spontaneo ascoltarlo e aiutarlo.', d: { SOC: 1 } },
    { id: 'p2', t: 'Mi interessa capire come pensano e crescono le persone (psicologia, educazione).', d: { SOC: 1 } },
    { id: 'e1', t: 'Mi interessa come funzionano aziende, soldi e mercati.', d: { ECO: 1 } },
    { id: 'e2', t: 'Organizzare, gestire un budget o convincere gli altri di un\'idea mi riesce bene.', d: { ECO: 1 } },
    { id: 'e3', t: 'Leggi, diritti e funzionamento della società mi incuriosiscono.', d: { ECO: 0.6, SOC: 0.4 } },
    { id: 'a1', t: 'Disegnare, dipingere o creare oggetti è qualcosa che faccio anche nel tempo libero.', d: { ART: 1 } },
    { id: 'a2', t: 'Noto subito colori, forme e stile (grafica, moda, architettura).', d: { ART: 1 } },
    { id: 'u1', t: 'Suono uno strumento, canto o ballo con impegno costante.', d: { MUS: 1 } },
    { id: 'o1', t: 'Lo sport ha un posto importante nella mia settimana.', d: { SPO: 1 } },
    { id: 'o2', t: 'Mi interessa come funziona il corpo durante l\'allenamento e il recupero.', d: { SPO: 0.7, SCI: 0.3 } },
    { id: 'h1', t: 'Cucinare o preparare qualcosa per gli altri mi piace.', d: { HOS: 1 } },
    { id: 'h2', t: 'Accogliere le persone e farle sentire a loro agio mi riesce bene.', d: { HOS: 0.7, SOC: 0.3 } },
    { id: 'x1', t: 'Imparo meglio facendo, con le mani, che studiando sui libri.', d: { PRA: 1 } },
    { id: 'x2', t: 'Vorrei una scuola con molte ore di laboratorio fin dal primo anno.', d: { PRA: 1 } },
    { id: 'x3', t: 'Studiare tanta teoria, anche per ore, non mi pesa.', d: { PRA: 1 }, r: true }
  ];

  var UNI_Q = {
    id: 'uni', kind: 'choice', t: 'Prima di iniziare: dopo il diploma cosa immagini?',
    o: [
      { t: 'Andare all\'università', v: 1 },
      { t: 'Non lo so ancora, voglio tenermi aperte più strade', v: 0.55 },
      { t: 'Iniziare a lavorare il prima possibile', v: 0 }
    ]
  };

  // ------------------------------------------------------------------ indirizzi
  // w = pesi sulle aree, p = quota di pratica (0 teoria – 1 laboratorio), u = propensione università tipica
  var SCHOOLS = {
    CL:  { n: 'Liceo Classico', f: 'liceo_classico', w: { LET: 1, CLA: 1, MAT: 0.3 }, p: 0.05, u: 1, d: 'Latino, greco, letteratura e filosofia: una base culturale ampia e un metodo di studio solido.' },
    SC:  { n: 'Liceo Scientifico', f: 'liceo_scientifico', w: { MAT: 1, SCI: 0.9, LET: 0.4, CLA: 0.3 }, p: 0.15, u: 1, d: 'Matematica, fisica e scienze, con latino e materie umanistiche. Prepara a ingegneria, medicina e scienze.' },
    SCA: { n: 'Liceo Scientifico – Scienze applicate', f: 'liceo_scienze_applicate', w: { MAT: 1, SCI: 0.9, TEC: 0.7 }, p: 0.3, u: 0.95, d: 'Niente latino, più informatica e laboratori scientifici.' },
    SPO: { n: 'Liceo Scientifico – Sportivo', f: 'liceo_sportivo', w: { SPO: 1, SCI: 0.6, MAT: 0.6, ECO: 0.3 }, p: 0.35, u: 0.85, d: 'Materie scientifiche, diritto ed economia dello sport, discipline sportive.' },
    LI:  { n: 'Liceo Linguistico', f: 'liceo_linguistico', w: { LIN: 1, LET: 0.7 }, p: 0.1, u: 0.9, d: 'Tre lingue straniere con letteratura e cultura dei paesi.' },
    SU:  { n: 'Liceo delle Scienze umane', f: 'liceo_scienze_umane', w: { SOC: 1, LET: 0.7 }, p: 0.15, u: 0.85, d: 'Psicologia, pedagogia, sociologia e filosofia.' },
    LES: { n: 'Liceo Economico sociale', f: 'liceo_economico_sociale', w: { ECO: 0.8, SOC: 0.7, LIN: 0.4, LET: 0.4 }, p: 0.15, u: 0.85, d: 'Diritto, economia e scienze umane, due lingue straniere, niente latino.' },
    AR:  { n: 'Liceo Artistico', f: 'liceo_artistico', w: { ART: 1, LET: 0.3 }, p: 0.5, u: 0.7, d: 'Discipline artistiche e laboratori: arti figurative, design, architettura, grafica.' },
    MU:  { n: 'Liceo Musicale e coreutico', f: 'liceo_musicale', w: { MUS: 1, ART: 0.3 }, p: 0.5, u: 0.75, d: 'Musica o danza ogni giorno, con le materie liceali. Si accede con una prova.' },
    INF: { n: 'Tecnico Informatica e telecomunicazioni', f: 'tecnico_informatica', w: { TEC: 1, MAT: 0.7 }, p: 0.55, u: 0.6, d: 'Programmazione, reti, sistemi e sicurezza.' },
    ELE: { n: 'Tecnico Elettronica ed elettrotecnica', f: 'tecnico_elettronica', w: { MEC: 0.9, TEC: 0.6, MAT: 0.6 }, p: 0.6, u: 0.55, d: 'Circuiti, automazione, robotica e impianti elettrici.' },
    MCC: { n: 'Tecnico Meccanica, meccatronica ed energia', f: 'tecnico_meccanica', w: { MEC: 1, MAT: 0.6 }, p: 0.65, u: 0.5, d: 'Progettazione al CAD, macchine, motori ed energia.' },
    CAT: { n: 'Tecnico Costruzioni, ambiente e territorio', f: 'tecnico_costruzione_ambiente', w: { MEC: 0.7, MAT: 0.6, ART: 0.5, NAT: 0.3 }, p: 0.55, u: 0.55, d: 'L\'ex geometra: progettare edifici, cantieri, topografia.' },
    AGR: { n: 'Tecnico Agraria e agroindustria', f: 'tecnico_agraria', w: { NAT: 1, SCI: 0.6, ECO: 0.3 }, p: 0.6, u: 0.5, d: 'Produzioni agricole, trasformazione degli alimenti, gestione del territorio.' },
    CHI: { n: 'Tecnico Chimica, materiali e biotecnologie', f: 'tecnico_chimica', w: { SCI: 1, MAT: 0.5, NAT: 0.3 }, p: 0.6, u: 0.6, d: 'Analisi di laboratorio, biotecnologie, ambiente e salute.' },
    GRA: { n: 'Tecnico Grafica e comunicazione', f: 'tecnico_grafica', w: { ART: 0.9, TEC: 0.7 }, p: 0.6, u: 0.45, d: 'Grafica digitale, fotografia, video, web e stampa.' },
    MOD: { n: 'Tecnico Sistema moda', f: 'tecnico_moda', w: { ART: 0.9, MEC: 0.3, ECO: 0.3 }, p: 0.6, u: 0.4, d: 'Ideazione e produzione di capi, tessuti e accessori.' },
    TRA: { n: 'Tecnico Trasporti e logistica', f: 'tecnico_trasporti', w: { MEC: 0.8, MAT: 0.5, LIN: 0.3 }, p: 0.6, u: 0.45, d: 'Navi, aerei, conduzione dei mezzi e logistica.' },
    AFM: { n: 'Tecnico Amministrazione, finanza e marketing', f: 'tecnico_afm', w: { ECO: 1, MAT: 0.5, LIN: 0.3 }, p: 0.35, u: 0.55, d: 'L\'ex ragioneria: economia aziendale, diritto, marketing.' },
    TUR: { n: 'Tecnico Turismo', f: 'tecnico_turismo', w: { LIN: 0.9, ECO: 0.6, HOS: 0.3 }, p: 0.4, u: 0.5, d: 'Tre lingue, marketing del territorio, gestione di imprese turistiche.' },
    PAG: { n: 'Professionale Agricoltura e ambiente', f: 'professionale_agricoltura', w: { NAT: 1, MEC: 0.4 }, p: 0.85, u: 0.25, d: 'Coltivazioni, allevamento e cura del territorio, con molta pratica.' },
    ALB: { n: 'Professionale Alberghiero (Enogastronomia)', f: 'professionale_alberghiero', w: { HOS: 1, LIN: 0.3 }, p: 0.9, u: 0.2, d: 'Cucina, sala-bar, pasticceria e accoglienza.' },
    SAS: { n: 'Professionale Sanità e assistenza sociale', f: 'professionale_arti_sanitarie', w: { SOC: 1, SCI: 0.4 }, p: 0.75, u: 0.35, d: 'Assistenza a bambini, anziani e persone fragili, con tirocini.' },
    ACQ: { n: 'Professionale Gestione delle acque', f: 'professionale_gestione_acque', w: { NAT: 0.9, SCI: 0.5, MEC: 0.5 }, p: 0.85, u: 0.25, d: 'Impianti idrici, depurazione e tutela dell\'ambiente.' },
    MIT: { n: 'Professionale Industria e artigianato per il Made in Italy', f: 'professionale_made_in_italy', w: { ART: 0.7, MEC: 0.7 }, p: 0.9, u: 0.2, d: 'Produzioni artigianali e industriali: legno, metalli, tessile, ceramica.' },
    MAN: { n: 'Professionale Manutenzione e assistenza tecnica', f: 'professionale_manutenzione', w: { MEC: 1 }, p: 0.95, u: 0.15, d: 'Installare e riparare impianti, veicoli e macchinari.' },
    ODO: { n: 'Professionale Odontotecnico', f: 'professionale_odontotecnico', w: { MEC: 0.7, SCI: 0.5, ART: 0.3 }, p: 0.9, u: 0.3, d: 'Laboratorio per realizzare protesi dentarie: precisione e manualità.' },
    OTT: { n: 'Professionale Ottico', f: 'professionale_ottico', w: { SCI: 0.6, MEC: 0.5, SOC: 0.4 }, p: 0.85, u: 0.3, d: 'Lenti, occhiali e misura della vista, con contatto con il pubblico.' },
    PES: { n: 'Professionale Pesca e produzioni ittiche', f: 'professionale_pesca_commerciale', w: { NAT: 0.9, MEC: 0.5 }, p: 0.9, u: 0.15, d: 'Pesca, acquacoltura e lavoro in mare.' },
    COM: { n: 'Professionale Servizi commerciali', f: 'professionale_servizi_commerciali', w: { ECO: 0.9, SOC: 0.3, TEC: 0.3 }, p: 0.75, u: 0.3, d: 'Vendita, amministrazione pratica, comunicazione e web marketing.' },
    CUL: { n: 'Professionale Servizi culturali e dello spettacolo', f: 'professionale_servizi_culturali', w: { ART: 0.7, MUS: 0.4, TEC: 0.4, LET: 0.3 }, p: 0.75, u: 0.35, d: 'Produzione audiovisiva, eventi, fotografia e beni culturali.' }
  };

  // ------------------------------------------------------------------ domande mirate
  // b = bonus all'affinità degli indirizzi indicati se scegli quella risposta
  var B = 0.07;
  function bonus(keys, v) { var o = {}; keys.forEach(function (k) { o[k] = v === undefined ? B : v; }); return o; }
  var DISCRIMINATORS = [
    { id: 'q_latino', t: 'Latino per 5 anni (e magari anche greco): come la vedi?', o: [
      { t: 'Mi piacerebbe, anche il greco', b: bonus(['CL']) },
      { t: 'Il latino va bene, il greco no', b: bonus(['SC', 'LI', 'SU']) },
      { t: 'Preferirei evitarlo', b: bonus(['SCA', 'LES', 'SPO', 'INF', 'AFM', 'TUR', 'CHI']) } ] },
    { id: 'q_scient', t: 'Nel tuo liceo scientifico ideale, a cosa daresti più ore?', o: [
      { t: 'Latino, storia e filosofia accanto a matematica e fisica', b: bonus(['SC']) },
      { t: 'Informatica e laboratori di scienze', b: bonus(['SCA']) },
      { t: 'Scienze motorie, diritto ed economia dello sport', b: bonus(['SPO']) } ] },
    { id: 'q_pc', t: 'Davanti a un computer, cosa ti attira di più?', o: [
      { t: 'Scrivere il codice che lo fa funzionare', b: bonus(['INF', 'SCA']) },
      { t: 'I circuiti e i componenti elettronici', b: bonus(['ELE']) },
      { t: 'Creare grafiche, video o siti belli da vedere', b: bonus(['GRA', 'CUL']) },
      { t: 'Usarlo come strumento, non mi interessa come funziona', b: bonus(['AFM', 'COM', 'TUR'], 0.03) } ] },
    { id: 'q_costruire', t: 'Se dovessi costruire qualcosa, sceglieresti di…', o: [
      { t: 'progettare una casa o un edificio', b: bonus(['CAT']) },
      { t: 'progettare un motore o una macchina', b: bonus(['MCC']) },
      { t: 'realizzare l\'impianto elettrico o un robot', b: bonus(['ELE']) },
      { t: 'riparare con le mie mani ciò che si rompe', b: bonus(['MAN']) },
      { t: 'creare un oggetto artigianale curato nei dettagli', b: bonus(['MIT', 'ODO']) } ] },
    { id: 'q_persone', t: 'Lavorare con le persone: quale ruolo ti somiglia di più?', o: [
      { t: 'Capire la mente e insegnare (psicologia, educazione)', b: bonus(['SU']) },
      { t: 'Assistere concretamente chi ha bisogno (bambini, anziani, persone fragili)', b: bonus(['SAS']) },
      { t: 'Occuparmi di leggi, diritti ed economia della società', b: bonus(['LES']) },
      { t: 'Consigliare e servire clienti', b: bonus(['COM', 'OTT', 'ALB'], 0.05) } ] },
    { id: 'q_lingue', t: 'Le lingue straniere ti servono soprattutto per…', o: [
      { t: 'leggere libri e capire la cultura di altri popoli', b: bonus(['LI']) },
      { t: 'lavorare nel turismo e accogliere viaggiatori', b: bonus(['TUR', 'ALB']) },
      { t: 'fare affari con aziende estere', b: bonus(['AFM', 'LES']) },
      { t: 'non sono una priorità per me', b: {} } ] },
    { id: 'q_arte', t: 'Il tuo modo di creare è soprattutto…', o: [
      { t: 'disegno, pittura, scultura, architettura', b: bonus(['AR']) },
      { t: 'grafica digitale, foto e video', b: bonus(['GRA', 'CUL']) },
      { t: 'moda: abiti, tessuti, accessori', b: bonus(['MOD']) },
      { t: 'musica o danza', b: bonus(['MU']) },
      { t: 'oggetti artigianali (legno, metalli, ceramica)', b: bonus(['MIT']) } ] },
    { id: 'q_scienze', t: 'In ambito scientifico, cosa ti piacerebbe fare davvero?', o: [
      { t: 'Studiare matematica e fisica a fondo', b: bonus(['SC']) },
      { t: 'Analisi in laboratorio: chimica e biologia', b: bonus(['CHI']) },
      { t: 'Lavorare con natura, piante, animali e alimenti', b: bonus(['AGR', 'PAG']) },
      { t: 'Strumenti per la salute: occhiali, protesi', b: bonus(['OTT', 'ODO']) },
      { t: 'Lo studio del corpo e dello sport', b: bonus(['SPO']) } ] },
    { id: 'q_economia', t: 'Nel mondo del lavoro economico, cosa ti attira?', o: [
      { t: 'Bilanci, finanza e marketing', b: bonus(['AFM']) },
      { t: 'Vendere, gestire un negozio o un e-commerce', b: bonus(['COM']) },
      { t: 'Organizzare viaggi ed eventi', b: bonus(['TUR', 'CUL']) },
      { t: 'Capire l\'economia di un paese e le sue leggi', b: bonus(['LES']) } ] },
    { id: 'q_natura', t: 'Natura e ambiente: dove ti vedi?', o: [
      { t: 'In campagna, tra coltivazioni e allevamenti', b: bonus(['PAG', 'AGR']) },
      { t: 'In mare, tra pesca e acquacoltura', b: bonus(['PES']) },
      { t: 'Negli impianti che depurano e distribuiscono l\'acqua', b: bonus(['ACQ']) },
      { t: 'In laboratorio, ad analizzare campioni', b: bonus(['CHI']) } ] },
    { id: 'q_pratica', t: 'Pensando ai prossimi 5 anni, preferiresti…', o: [
      { t: 'tanto laboratorio e un mestiere pronto dopo il diploma', b: bonus(['MAN', 'ALB', 'MIT', 'PAG', 'SAS', 'ODO', 'OTT', 'PES', 'ACQ', 'COM', 'CUL'], 0.05) },
      { t: 'un equilibrio tra teoria e laboratorio, con la possibilità di continuare', b: bonus(['INF', 'ELE', 'MCC', 'CAT', 'AGR', 'CHI', 'GRA', 'MOD', 'TRA', 'AFM', 'TUR'], 0.05) },
      { t: 'tanta teoria per prepararmi all\'università', b: bonus(['CL', 'SC', 'SCA', 'LI', 'SU', 'LES', 'SPO'], 0.05) } ] },
    { id: 'q_mezzi', t: 'Navi, aerei e logistica ti affascinano?', o: [
      { t: 'Sì, mi piacerebbe condurli o organizzarne i viaggi', b: bonus(['TRA'], 0.1) },
      { t: 'Preferisco auto, moto e macchinari', b: bonus(['MCC', 'MAN']) },
      { t: 'Non particolarmente', b: {} } ] },
    { id: 'q_precisione', t: 'Un lavoro di precisione: quale ti piacerebbe di più?', o: [
      { t: 'Realizzare protesi dentarie in laboratorio', b: bonus(['ODO'], 0.1) },
      { t: 'Preparare lenti e occhiali e misurare la vista ai clienti', b: bonus(['OTT'], 0.1) },
      { t: 'Riparare macchinari e impianti', b: bonus(['MAN']) },
      { t: 'Creare pezzi artigianali o di design', b: bonus(['MIT']) } ] },
    { id: 'q_cucina', t: 'Tra queste attività pratiche, quale sceglieresti?', o: [
      { t: 'Cucina, pasticceria o sala-bar', b: bonus(['ALB'], 0.1) },
      { t: 'Lavorare legno, metalli o tessuti', b: bonus(['MIT', 'MOD']) },
      { t: 'Riparare impianti e veicoli', b: bonus(['MAN']) },
      { t: 'Nessuna di queste', b: {} } ] }
  ];

  var SCALE = [
    { v: 1, t: 'Per niente' }, { v: 2, t: 'Poco' }, { v: 3, t: 'Abbastanza' }, { v: 4, t: 'Molto' }, { v: 5, t: 'Moltissimo' }
  ];

  // ------------------------------------------------------------------ calcolo
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /** Profilo utente: valori 0–1 per area (0.5 se nessuna risposta utile) */
  function userProfile(answers) {
    var sum = {}, wsum = {}, neutral = 0, rated = 0, uni = 0.55;
    Object.keys(answers).forEach(function (id) {
      var a = answers[id];
      if (id === 'uni') { uni = a; return; }
      var item = ITEMS_BY_ID[id];
      if (!item) return;
      if (a === null) { neutral++; return; }
      rated++;
      var v = (a - 1) / 4;
      if (item.r) v = 1 - v;
      Object.keys(item.d).forEach(function (k) { sum[k] = (sum[k] || 0) + v * item.d[k]; wsum[k] = (wsum[k] || 0) + item.d[k]; });
    });
    var prof = {};
    Object.keys(DIMS).concat(['PRA']).forEach(function (k) { prof[k] = wsum[k] ? sum[k] / wsum[k] : 0.5; });
    prof.UNI = uni;
    return { p: prof, neutral: neutral, rated: rated };
  }

  function scoreSchools(prof, bonuses) {
    return Object.keys(SCHOOLS).map(function (key) {
      var s = SCHOOLS[key], num = 0, den = 0, pen = 0;
      Object.keys(s.w).forEach(function (d) {
        var w = s.w[d], u = prof[d];
        num += w * u; den += w;
        if (w >= 0.8 && u < 0.35) pen += (0.35 - u) * w * 0.9;   // materia centrale che non interessa
      });
      var interest = den ? num / den : 0;
      var practice = 1 - Math.abs(s.p - prof.PRA);
      var uni = 1 - Math.abs(s.u - prof.UNI);
      var score = 0.68 * interest + 0.17 * practice + 0.15 * uni - pen + (bonuses[key] || 0);
      return { key: key, score: Math.max(0, Math.min(1, score)), interest: interest };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  function bonusesFrom(answers) {
    var b = {};
    DISCRIMINATORS.forEach(function (q) {
      var i = answers[q.id];
      if (i === undefined || i === null) return;
      var opt = q.o[i]; if (!opt) return;
      Object.keys(opt.b).forEach(function (k) { b[k] = (b[k] || 0) + opt.b[k]; });
    });
    return b;
  }

  /** Prossima domanda mirata: quella che separa meglio gli indirizzi in testa */
  function nextDiscriminator(ranking, asked) {
    var top = ranking.slice(0, 5).map(function (r) { return r.key; });
    var best = null, bestScore = 0;
    DISCRIMINATORS.forEach(function (q) {
      if (asked[q.id]) return;
      var covered = {};
      q.o.forEach(function (o, oi) { Object.keys(o.b).forEach(function (k) { if (top.indexOf(k) > -1) covered[k] = oi; }); });
      var keys = Object.keys(covered);
      var distinctOptions = {}; keys.forEach(function (k) { distinctOptions[covered[k]] = 1; });
      if (keys.length < 2 || Object.keys(distinctOptions).length < 2) return;   // deve separare almeno due candidati
      var rel = keys.reduce(function (s, k) { return s + (5 - top.indexOf(k)); }, 0);
      if (rel > bestScore) { bestScore = rel; best = q; }
    });
    return best;
  }

  var ITEMS_BY_ID = {}; ITEMS.forEach(function (i) { ITEMS_BY_ID[i.id] = i; });

  // ------------------------------------------------------------------ interfaccia
  var MAX_DISCR = 6, MIN_DISCR = 3, MARGIN = 0.06;
  var state = { queue: [], pos: 0, answers: {}, baseLen: 0 };
  var $ = function (id) { return document.getElementById(id); };

  function start() {
    state.queue = [UNI_Q].concat(shuffle(ITEMS.slice()).map(function (i) { return { id: i.id, kind: 'scale', t: i.t }; }));
    state.baseLen = state.queue.length;
    state.pos = 0; state.answers = {};
    $('intro').hidden = true; $('quiz-ui').hidden = false; $('result').hidden = true;
    render();
  }

  function discrCount() { return state.queue.length - state.baseLen; }

  function ensureNext() {
    if (state.pos < state.queue.length) return true;
    // fase mirata
    var up = userProfile(state.answers).p;
    var ranking = scoreSchools(up, bonusesFrom(state.answers));
    var asked = {}; state.queue.forEach(function (q) { asked[q.id] = true; });
    var margin = ranking[0].score - ranking[1].score;
    if (discrCount() >= MAX_DISCR || (discrCount() >= MIN_DISCR && margin >= MARGIN)) return false;
    var q = nextDiscriminator(ranking, asked);
    if (!q) return false;
    state.queue.push({ id: q.id, kind: 'choice', t: q.t, o: q.o.map(function (o, i) { return { t: o.t, v: i }; }), focus: true });
    return true;
  }

  function render() {
    if (!ensureNext()) return showResults();
    var q = state.queue[state.pos];
    var est = state.baseLen + MIN_DISCR + 1;
    var done = Math.min(state.pos / Math.max(est, state.queue.length), 0.98);
    $('progress-fill').style.width = Math.round(done * 100) + '%';
    $('progress-bar').setAttribute('aria-valuenow', String(Math.round(done * 100)));
    $('step-info').textContent = q.focus ? 'Domande mirate: stiamo confrontando gli indirizzi più vicini a te' : 'Domanda ' + (state.pos + 1) + ' di circa ' + est;
    $('q-text').textContent = q.t;
    var box = $('q-options');
    box.innerHTML = '';
    box.className = 'options ' + (q.kind === 'scale' ? 'options--scale' : 'options--choice');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-labelledby', 'q-text');
    var current = state.answers[q.id];
    if (q.kind === 'scale') {
      SCALE.forEach(function (s) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'scale-btn' + (current === s.v ? ' is-selected' : '');
        b.innerHTML = '<span class="scale-num">' + s.v + '</span><span class="scale-label">' + s.t + '</span>';
        b.setAttribute('aria-label', s.v + ' su 5: ' + s.t);
        b.addEventListener('click', function () { answer(q, s.v); });
        box.appendChild(b);
      });
      var skip = document.createElement('button');
      skip.type = 'button'; skip.className = 'skip-btn'; skip.textContent = 'Non so / salta';
      skip.addEventListener('click', function () { answer(q, null); });
      box.appendChild(skip);
    } else {
      q.o.forEach(function (o) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'choice-btn' + (current === o.v ? ' is-selected' : '');
        b.textContent = o.t;
        b.addEventListener('click', function () { answer(q, o.v); });
        box.appendChild(b);
      });
    }
    $('back-btn').classList.toggle('visible', state.pos > 0);
    var first = box.querySelector('button'); if (first && document.activeElement && document.activeElement.closest && document.activeElement.closest('#q-options')) first.focus();
  }

  function answer(q, v) {
    state.answers[q.id] = v;
    state.pos++;
    render();
  }

  function back() {
    if (state.pos === 0) return;
    state.pos--;
    var q = state.queue[state.pos];
    delete state.answers[q.id];
    // le domande mirate successive vanno ricalcolate
    if (state.queue.length > Math.max(state.baseLen, state.pos + 1)) {
      state.queue.slice(state.pos + 1).forEach(function (x) { delete state.answers[x.id]; });
      state.queue = state.queue.slice(0, Math.max(state.baseLen, state.pos + 1));
    }
    render();
  }

  function pct(x) { return Math.round(x * 100); }
  /** Affinità mostrata: tetto al 97% perché nessun test può garantire un 100% */
  function aff(x) { return Math.min(97, pct(x)); }

  function reasons(key, prof) {
    var s = SCHOOLS[key];
    var good = Object.keys(s.w).map(function (d) { return { d: d, v: s.w[d] * prof[d], u: prof[d], w: s.w[d] }; })
      .filter(function (x) { return x.u >= 0.6; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 2).map(function (x) { return '«' + DIMS[x.d] + '»'; });
    var weak = Object.keys(s.w).filter(function (d) { return s.w[d] >= 0.6 && prof[d] < 0.4; }).map(function (d) { return '«' + DIMS[d] + '»'; });
    return { good: good, weak: weak };
  }

  function practiceLabel(p) { return p < 0.3 ? 'più teoria che laboratorio' : p < 0.65 ? 'equilibrio tra teoria e laboratorio' : 'molte ore di laboratorio'; }

  // Filtro "Solo Valdelsa": mostra solo gli indirizzi che si studiano in zona (dati in scuole-zona.js).
  // Si può preimpostare con ?zona=valdelsa (es. nei link per le scuole della zona).
  var zonaMode = (function () {
    try {
      var q = new URLSearchParams(location.search).get('zona');
      if (q === 'valdelsa' || q === 'tutte') return q;
      return localStorage.getItem('uty_zona') === 'valdelsa' ? 'valdelsa' : 'tutte';
    } catch (e) { return 'tutte'; }
  })();
  var lastResult = null;

  function showResults() {
    var up = userProfile(state.answers);
    var prof = up.p;
    var ranking = scoreSchools(prof, bonusesFrom(state.answers));
    var flat = (function () { var v = Object.keys(DIMS).map(function (k) { return prof[k]; }); return Math.max.apply(null, v) - Math.min.apply(null, v) < 0.35; })();
    lastResult = { up: up, prof: prof, ranking: ranking, flat: flat, first: true };

    $('quiz-ui').hidden = true; $('result').hidden = false;
    $('progress-fill').style.width = '100%';
    renderResults();
  }

  function dove(slug) {
    var Z = window.UTYZona; if (!Z) return '';
    return Z.scuoleCon(slug).map(function (sc) { return sc.comune + ' (' + sc.nome + ')'; }).join(' · ');
  }

  function renderResults() {
    var R = lastResult, up = R.up, prof = R.prof, ranking = R.ranking, flat = R.flat;
    var Z = window.UTYZona;
    var valdelsa = zonaMode === 'valdelsa' && !!Z;
    var pool = valdelsa ? ranking.filter(function (r) { return Z.scuoleCon(SCHOOLS[r.key].f).length > 0; }) : ranking;
    var top3 = pool.slice(0, 3);
    var margin = top3[0].score - top3[1].score;

    var esc = window.UTY ? UTY.esc : function (s) { return String(s); };
    var list = $('results-list');
    var html = '';

    if (Z) {
      html += '<div class="zona-switch" role="group" aria-label="Quali indirizzi mostrare">' +
        '<button type="button" data-zona="tutte" aria-pressed="' + (!valdelsa) + '">Tutti gli indirizzi</button>' +
        '<button type="button" data-zona="valdelsa" aria-pressed="' + valdelsa + '">Solo Valdelsa</button></div>';
      if (valdelsa) {
        html += '<p class="zona-note">Vedi solo gli indirizzi che puoi frequentare tra Empolese Valdelsa e Valdelsa senese.';
        if (ranking[0].key !== top3[0].key) html += ' In assoluto il più vicino a te sarebbe <b>' + esc(SCHOOLS[ranking[0].key].n) + '</b>, che in zona non c\'è.';
        html += '</p>';
      }
    }

    // affidabilità del risultato
    var note;
    if (up.neutral > ITEMS.length * 0.3 || flat) {
      note = 'Hai interessi molto distribuiti o hai saltato diverse domande: considera questi suggerimenti come punti di partenza e confrontali agli open day. Un liceo o un indirizzo ampio ti lascia più strade aperte.';
    } else if (margin < 0.03) {
      note = 'I primi due indirizzi sono quasi alla pari: vale la pena visitarli entrambi.';
    } else {
      note = 'Il primo indirizzo emerge con chiarezza rispetto agli altri.';
    }
    html += '<p class="result-note">' + esc(note) + '</p>';

    top3.forEach(function (r, i) {
      var s = SCHOOLS[r.key];
      var why = reasons(r.key, prof);
      html += '<a class="result-link" href="indirizzi/' + esc(s.f) + '.html" target="_blank" rel="noopener">' +
        '<article class="result-card' + (i === 0 ? ' top' : '') + '">' +
          '<div class="result-head"><span class="rank">' + (i === 0 ? 'Più affine' : (i + 1) + 'ª alternativa') + '</span>' +
          '<span class="match" aria-label="Affinità ' + aff(r.score) + ' per cento">' + aff(r.score) + '%</span></div>' +
          '<h3>' + esc(s.n) + '</h3>' +
          '<p>' + esc(s.d) + '</p>' +
          (why.good.length ? '<p class="why"><b>Perché:</b> ti interessano ' + esc(why.good.join(' e ')) + '. Prevede ' + esc(practiceLabel(s.p)) + '.</p>' : '<p class="why"><b>Perché:</b> prevede ' + esc(practiceLabel(s.p)) + ', in linea con le tue risposte.</p>') +
          (why.weak.length ? '<p class="warn"><b>Da considerare:</b> richiede ' + esc(why.weak.join(', ')) + (why.weak.length > 1 ? ', aree che per ora ti interessano poco.' : ', un\'area che per ora ti interessa poco.') + '</p>' : '') +
          (valdelsa ? '<p class="where"><b>Dove:</b> ' + esc(dove(s.f)) + '</p>' : '') +
          '<span class="more">Scopri l\'indirizzo →</span>' +
        '</article></a>';
    });
    if (!valdelsa) html += '<p class="result-zone">Dove si studiano in zona (Empolese Valdelsa e Valdelsa senese): ' +
      top3.map(function (r) { var s = SCHOOLS[r.key]; return '<a href="trova-scuola.html?indirizzo=' + encodeURIComponent(s.f) + '" target="_blank" rel="noopener">' + esc(s.n) + '</a>'; }).join(' · ') + '</p>';

    // profilo interessi
    var dims = Object.keys(DIMS).map(function (k) { return { k: k, v: prof[k] }; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 5);
    html += '<section class="profile-box" aria-labelledby="pf-title"><h3 id="pf-title">Le tue aree più forti</h3>' +
      dims.map(function (d) { return '<div class="pf-row"><span>' + esc(DIMS[d.k]) + '</span><span class="pf-bar" role="img" aria-label="' + pct(d.v) + ' su 100"><span style="width:' + pct(d.v) + '%"></span></span></div>'; }).join('') +
      '<p class="pf-note">Teoria o pratica: ' + esc(prof.PRA < 0.35 ? 'preferisci lo studio teorico' : prof.PRA < 0.65 ? 'ti va bene un mix' : 'impari meglio facendo') + '.</p></section>';

    html += '<div class="fb-box" id="fb-box"><p>Il risultato ti sembra giusto?</p><div class="fb-actions">' +
      '<button type="button" data-fb="1">Sì</button><button type="button" data-fb="0">Non proprio</button></div></div>';
    html += '<p class="disclaimer">Il test dà un\'indicazione, non un verdetto. Parlane con famiglia e insegnanti e visita le scuole agli open day.</p>';
    list.innerHTML = html;

    var names = top3.map(function (r) { return SCHOOLS[r.key].n; });
    var description = 'Aree più forti: ' + dims.slice(0, 3).map(function (d) { return DIMS[d.k]; }).join(', ') + '.';
    if (window.UTYShare) UTYShare.mount($('share-slot'), names);
    bindFeedback(names[0]);

    list.querySelectorAll('button[data-zona]').forEach(function (b) {
      b.addEventListener('click', function () {
        var m = b.getAttribute('data-zona');
        if (m === zonaMode) return;
        zonaMode = m;
        try { localStorage.setItem('uty_zona', m); } catch (e) { /* niente */ }
        renderResults();
        var nb = list.querySelector('button[data-zona="' + m + '"]'); if (nb) nb.focus();
      });
    });

    if (R.first) {
      R.first = false;
      save(names, description);
      $('result').querySelector('h2').focus();
    }
  }

  // Valutazione anonima del risultato: solo indirizzo suggerito + sì/no
  function bindFeedback(topName) {
    var box = $('fb-box');
    if (!box) return;
    box.querySelectorAll('button[data-fb]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var accurate = b.getAttribute('data-fb') === '1';
        box.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
        try {
          if (window.supabaseClient) await supabaseClient.from('test_feedback').insert({ top_school: String(topName).slice(0, 80), accurate: accurate });
        } catch (e) { /* offline: la valutazione si perde, il test funziona lo stesso */ }
        box.innerHTML = '<p role="status">' + (accurate ? 'Grazie! Ci aiuta a capire che il test funziona.' : 'Grazie, ci serve per migliorare il test. Guarda anche le alternative qui sopra.') + '</p>';
      });
    });
  }

  async function save(names, description) {
    if (!window.supabaseClient) return;
    try {
      var r = await supabaseClient.auth.getSession();
      var session = r.data.session;
      if (!session) { $('save-note').innerHTML = '<a href="login.html?next=test.html" target="_top">Accedi</a> per salvare il risultato nel tuo profilo, oppure <a href="classe.html" target="_top">entra con la tua classe</a>.'; return; }
      if (session.user.is_anonymous) {
        var c = await supabaseClient.rpc('save_class_result', { p_names: names, p_description: description });
        $('save-note').innerHTML = (c.error || c.data == null)
          ? 'Non sei collegato a una classe: <a href="classe.html" target="_top">rientra con codice e numero</a>.'
          : 'Risultato salvato per Utente ' + Number(c.data) + '. Il docente lo vede nella pagina della classe.';
        return;
      }
      var u = await supabaseClient.from('profiles').update({ top_3_schools: names, test_description: description, updated_at: new Date().toISOString() }).eq('id', session.user.id);
      $('save-note').textContent = u.error ? 'Non è stato possibile salvare il risultato nel profilo.' : 'Risultato salvato nel tuo profilo.';
    } catch (e) { /* offline: nessun salvataggio */ }
  }

  function init() {
    $('start-btn').addEventListener('click', start);
    $('back-btn').addEventListener('click', back);
    $('restart-btn').addEventListener('click', function () { $('share-slot').innerHTML = ''; $('save-note').textContent = ''; start(); });
    document.addEventListener('keydown', function (e) {
      if ($('quiz-ui').hidden || e.altKey || e.ctrlKey || e.metaKey) return;
      if (/^[1-5]$/.test(e.key)) {
        var btns = $('q-options').querySelectorAll('.scale-btn, .choice-btn');
        var b = btns[parseInt(e.key, 10) - 1]; if (b) { e.preventDefault(); b.click(); }
      } else if (e.key === 'Backspace' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); back(); }
    });
    $('item-count').textContent = String(ITEMS.length + 1);
    if (window.self !== window.top) document.body.classList.add('in-frame');
  }

  // esposto per i test automatici
  window.UTYTest = { DIMS: DIMS, ITEMS: ITEMS, SCHOOLS: SCHOOLS, DISCRIMINATORS: DISCRIMINATORS, userProfile: userProfile, scoreSchools: scoreSchools, bonusesFrom: bonusesFrom, nextDiscriminator: nextDiscriminator };
  if (typeof document !== 'undefined' && document.getElementById) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  }
})();
