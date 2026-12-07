(function () {
  const config = window.__SUPABASE_CONFIG__ || {};
  const SUPABASE_URL = config.url || 'https://vhriezvlybptfadcbivw.supabase.co';
  const SUPABASE_ANON_KEY =
    config.anonKey ||
    config.publishableKey ||
    'sb_publishable_A-kPmRISnMjnclIR2Dq_fA_j-i3eS00';

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    console.warn(
      'Supabase JS library not found. Include https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2 before supabaseClient.js to use browser-side Supabase features.'
    );
    window.supabaseClient = null;
    return;
  }

  window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  window.SUPABASE_CONFIG = { url: SUPABASE_URL };
})();