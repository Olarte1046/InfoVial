/**
 * InfoVial - Supabase client configuration.
 *
 * The values below are public by design (the anon key ships in the browser).
 * They are only safe while the Row Level Security migration in
 * supabase/migrations/20261223000001_harden_profiles_security.sql is applied.
 *
 * When the Supabase project is restored or recreated, replace SUPABASE_URL and
 * SUPABASE_ANON_KEY with the new project's values and redeploy.
 */
(function () {
    'use strict';

    var SUPABASE_URL = 'https://qrhrjtuifgukemkqwhar.supabase.co';
    var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFyaHJqdHVpZmd1a2Vta3F3aGFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5NDEyNDcsImV4cCI6MjA5MzUxNzI0N30.HZAbrHiKRdIjRwYmlZibXU_iJIyoqDtl0dSlY-_l4NY';

    window.INFOVIAL_SUPABASE = Object.freeze({
        url: SUPABASE_URL
    });

    if (
        !window.supabase ||
        typeof window.supabase.createClient !== 'function'
    ) {
        console.error(
            'InfoVial: Supabase library failed to load. Backend features are unavailable.'
        );
        window.supabaseClient = null;
        return;
    }

    try {
        window.supabaseClient = window.supabase.createClient(
            SUPABASE_URL,
            SUPABASE_ANON_KEY,
            {
                auth: {
                    persistSession: true,
                    autoRefreshToken: true
                }
            }
        );
    } catch (err) {
        console.error(
            'InfoVial: Supabase client could not be initialised.',
            err && err.message
        );
        window.supabaseClient = null;
    }
})();
