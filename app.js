async function testSupabaseConnection() {
  const client = window.supabaseClient;
  if (!client) {
    console.warn('Supabase client is not initialized. Load the Supabase JS CDN and supabaseClient.js first.');
    return;
  }

  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      console.error('Supabase auth check failed:', error.message);
      return;
    }

    console.log('Supabase client initialized successfully.', {
      url: window.SUPABASE_CONFIG?.url,
      hasSession: Boolean(data?.session)
    });
  } catch (err) {
    console.error('Supabase connection test error:', err);
  }
}

// Run the function when the page loads in a browser environment
if (typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', testSupabaseConnection);
}