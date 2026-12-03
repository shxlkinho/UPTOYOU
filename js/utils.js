/**
 * Utility condivise. Regola d'oro anti-XSS: qualsiasi dato che arriva
 * dal database o dall'utente va inserito con textContent oppure passato
 * da UTY.esc() prima di finire in innerHTML.
 */
(function () {
  'use strict';
  var MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

  function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"'`]/g, function (c) { return MAP[c]; });
  }

  /** Consente solo URL http(s) (o relativi); blocca javascript:, data:, ecc. */
  function safeUrl(value, fallback) {
    fallback = fallback || '#';
    if (!value) return fallback;
    try {
      var u = new URL(String(value), window.location.href);
      return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : fallback;
    } catch (e) { return fallback; }
  }

  /** Tag template: UTY.html`<p>${testo}</p>` esegue l'escape di ogni valore. */
  function html(strings) {
    var out = strings[0];
    for (var i = 1; i < arguments.length; i++) out += esc(arguments[i]) + strings[i];
    return out;
  }

  function el(tag, props, children) {
    var node = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === 'text') node.textContent = props[k];
      else if (k === 'class') node.className = props[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), props[k]);
      else node.setAttribute(k, props[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return node;
  }

  /** Argomento sicuro per handler inline: onclick="fn(${UTY.jsArg(id)})" */
  function jsArg(value) { return esc(JSON.stringify(value === null || value === undefined ? '' : String(value))); }

  function formatDate(iso) {
    try { return new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch (e) { return ''; }
  }

  /** Notifica non bloccante (sostituisce alert()). type: info | success | error */
  function toast(message, type) {
    var box = document.getElementById('uty-toasts');
    if (!box) {
      box = el('div', { id: 'uty-toasts', class: 'uty-toasts', 'aria-live': 'polite', role: 'status' });
      document.body.appendChild(box);
    }
    var t = el('div', { class: 'uty-toast uty-toast--' + (type || 'info'), text: message });
    box.appendChild(t);
    setTimeout(function () { t.classList.add('is-leaving'); setTimeout(function () { t.remove(); }, 300); }, 4200);
  }

  window.UTY = { esc: esc, safeUrl: safeUrl, html: html, el: el, jsArg: jsArg, formatDate: formatDate, toast: toast };
})();
