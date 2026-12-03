/**
 * UNICO punto di configurazione di Supabase per tutto il sito.
 * Richiede che js/vendor/supabase-2.119.1.min.js sia caricato prima.
 *
 * La chiave "publishable" è pensata per stare nel browser: la sicurezza
 * dei dati è garantita dalle policy RLS (vedi supabase/migrations/).
 * Non inserire MAI qui la chiave "secret"/"service_role".
 */
(function () {
  'use strict';
  var SUPABASE_URL = 'https://ccvaevbvnqkfgoarutwx.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_uXuSLaEAjNJwWJVJ3ywSDw_SB6YbMMo';

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    console.error('[UpToYou] Libreria Supabase non caricata.');
    return;
  }
  if (!window.supabaseClient) {
    window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }
})();
