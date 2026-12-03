/**
 * Card condivisibile del risultato del test.
 * Contiene SOLO i tre indirizzi suggeriti: niente nome, email, età,
 * scuola frequentata o risposte date. L'immagine è generata nel browser
 * (nessun dato viene inviato a server per crearla).
 */
(function () {
  'use strict';
  var W = 1080, H = 1350;
  var SITE = 'shxlkinho.github.io/UPTOYOU';
  var TEST_URL = 'https://shxlkinho.github.io/UPTOYOU/test.html';

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function wrap(ctx, text, maxW) {
    var words = String(text).split(/\s+/), lines = [], line = '';
    words.forEach(function (w) {
      var t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    });
    if (line) lines.push(line);
    return lines;
  }

  async function render(top) {
    try { await Promise.all(['800 64px Poppins', '600 40px Poppins', '400 30px Poppins'].map(function (f) { return document.fonts.load(f); })); } catch (e) { /* font di sistema */ }
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    var bg = ctx.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0d1622'); bg.addColorStop(1, '#080808');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    var glow = ctx.createRadialGradient(W * 0.85, 80, 10, W * 0.85, 80, 700); glow.addColorStop(0, 'rgba(79,172,254,0.28)'); glow.addColorStop(1, 'rgba(79,172,254,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    var accent = ctx.createLinearGradient(90, 0, W - 90, 0); accent.addColorStop(0, '#4facfe'); accent.addColorStop(1, '#00f2fe');

    ctx.textBaseline = 'alphabetic';
    ctx.font = '800 52px Poppins, sans-serif'; ctx.fillStyle = '#fff'; ctx.fillText('UP', 90, 150);
    var upW = ctx.measureText('UP').width; ctx.fillStyle = accent; ctx.fillText('TOYOU', 90 + upW, 150);

    ctx.fillStyle = '#a0a0a0'; ctx.font = '400 34px Poppins, sans-serif'; ctx.fillText('Il mio risultato del test di orientamento', 90, 270);
    ctx.fillStyle = '#fff'; ctx.font = '800 78px Poppins, sans-serif';
    ctx.fillText('Il mio percorso', 90, 370); ctx.fillStyle = accent; ctx.fillText('ideale è…', 90, 460);

    var y = 540;
    var items = top.slice(0, 3).map(function (name, i) {
      var font = (i === 0 ? '700 52px' : '600 40px') + ' Poppins, sans-serif';
      var lh = i === 0 ? 60 : 48;
      ctx.font = font;
      var lines = wrap(ctx, name, W - 280).slice(0, 2);
      return { name: name, font: font, lh: lh, lines: lines, h: 84 + lines.length * lh + 26 };
    });
    var available = H - 220 - y - 24 * (items.length - 1);
    var total = items.reduce(function (s, it) { return s + it.h; }, 0);
    var scale = total > available ? available / total : 1;
    items.forEach(function (it, i) {
      var h = it.h * scale;
      roundRect(ctx, 90, y, W - 180, h, 32);
      ctx.fillStyle = i === 0 ? 'rgba(79,172,254,0.12)' : 'rgba(255,255,255,0.04)'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = i === 0 ? '#4facfe' : 'rgba(255,255,255,0.12)'; ctx.stroke();
      ctx.fillStyle = i === 0 ? '#4facfe' : '#8a8a8a'; ctx.font = '600 28px Poppins, sans-serif';
      ctx.fillText(i === 0 ? '★  MIGLIOR MATCH' : (i + 1) + 'ª ALTERNATIVA', 140, y + 60 * scale);
      ctx.fillStyle = '#fff'; ctx.font = it.font;
      it.lines.forEach(function (l, k) { ctx.fillText(l, 140, y + (84 + it.lh * 0.8 + k * it.lh) * scale); });
      y += h + 24;
    });

    ctx.fillStyle = '#a0a0a0'; ctx.font = '400 32px Poppins, sans-serif'; ctx.fillText('E tu? Scopri il tuo percorso su', 90, H - 130);
    ctx.fillStyle = accent; ctx.font = '600 38px Poppins, sans-serif'; ctx.fillText(SITE, 90, H - 80);
    return c;
  }

  function toBlob(canvas) { return new Promise(function (r) { canvas.toBlob(r, 'image/png'); }); }

  async function mount(slot, top) {
    if (!slot || !top || !top.length) return;
    var clean = top.map(function (t) { return String(t).slice(0, 80); });
    slot.innerHTML = '';
    var box = UTY.el('section', { class: 'share-box', 'aria-labelledby': 'share-title' });
    box.appendChild(UTY.el('h3', { id: 'share-title', text: 'Condividi il tuo risultato' }));
    box.appendChild(UTY.el('p', { class: 'share-note', text: 'La card mostra solo i tre indirizzi suggeriti: nessun nome, email o risposta del test.' }));
    var preview = UTY.el('img', { class: 'share-preview', alt: 'Anteprima della card: ' + clean.join(', ') });
    box.appendChild(preview);
    var row = UTY.el('div', { class: 'share-actions' });
    box.appendChild(row);
    slot.appendChild(box);

    var canvas = await render(clean);
    var blob = await toBlob(canvas);
    var url = URL.createObjectURL(blob);
    preview.src = url;
    var file = new File([blob], 'uptoyou-risultato.png', { type: 'image/png' });
    var text = 'Secondo il test di UpToYou il mio percorso ideale è: ' + clean[0] + '. E il tuo?';

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      row.appendChild(UTY.el('button', { type: 'button', class: 'btn btn-primary-grad', text: 'Condividi', onclick: async function () {
        try { await navigator.share({ files: [file], title: 'Il mio risultato su UpToYou', text: text, url: TEST_URL }); }
        catch (e) { if (e && e.name !== 'AbortError') UTY.toast('Condivisione non riuscita: scarica l\'immagine.', 'error'); }
      } }));
    }
    row.appendChild(UTY.el('a', { class: 'btn', href: url, download: 'uptoyou-risultato.png', text: 'Scarica immagine' }));
    row.appendChild(UTY.el('button', { type: 'button', class: 'btn', text: 'Copia link al test', onclick: async function () {
      try { await navigator.clipboard.writeText(text + ' ' + TEST_URL); UTY.toast('Testo e link copiati.', 'success'); }
      catch (e) { window.prompt('Copia questo testo:', text + ' ' + TEST_URL); }
    } }));
  }

  window.UTYShare = { mount: mount, render: render };
})();
