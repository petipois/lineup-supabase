// @ts-check
import { defineConfig, envField } from 'astro/config';

import netlify from '@astrojs/netlify';

import vue from '@astrojs/vue';

import clerk from '@clerk/astro';

// Server values are read when a request runs (from Netlify's environment), not baked in
// at build time. Marked "secret" so Astro reads them at runtime; the Supabase URL, anon key
// and reCAPTCHA site key still reach the browser, but only through component props.
const runtime = { context: /** @type {const} */ ('server'), access: /** @type {const} */ ('secret') };

// https://astro.build/config
export default defineConfig({
  adapter: netlify(),
  integrations: [vue(), clerk()],
  output: 'server',
  env: {
    schema: {
      PUBLIC_SUPABASE_URL: envField.string({ ...runtime }),
      PUBLIC_SUPABASE_ANON_KEY: envField.string({ ...runtime }),
      SUPABASE_SERVICE_KEY: envField.string({ ...runtime }),
      PUBLIC_RECAPTCHA_SITE_KEY: envField.string({ ...runtime, optional: true }),
      RECAPTCHA_SECRET_KEY: envField.string({ ...runtime, optional: true }),
      // Google Analytics 4 measurement ID (G-XXXXXXX). Analytics is off when unset.
      PUBLIC_GA_MEASUREMENT_ID: envField.string({ ...runtime, optional: true }),
      // Resend (https://resend.com) sends the submission emails. Emails are skipped when unset.
      RESEND_API_KEY: envField.string({ ...runtime, optional: true }),
      // Sender, e.g. "Lineup <submissions@lineup.ludumlanding.com>" (the default). Its domain must be verified in Resend.
      EMAIL_FROM: envField.string({ ...runtime, optional: true }),
      // Who hears when an organiser fills out the waitlist (sent from feedback@lineup.ludumlanding.com). Off when unset.
      WAITLIST_NOTIFY_EMAIL: envField.string({ ...runtime, optional: true }),
    },
  },
});
