/// <reference path="../.astro/types.d.ts" />
/// <reference types="@clerk/astro/env" />

/**
 * Environment variables. Set them in .env locally (see .env.example) and in Netlify.
 * PUBLIC_ variables are sent to the browser; everything else stays on the server.
 */
interface ImportMetaEnv {
  /* Supabase */
  readonly PUBLIC_SUPABASE_URL: string;
  readonly PUBLIC_SUPABASE_ANON_KEY: string;
  /** Service-role key: bypasses row level security. Server only. */
  readonly SUPABASE_SERVICE_KEY: string;

  /* Clerk: organiser sign in. Read by @clerk/astro. */
  readonly PUBLIC_CLERK_PUBLISHABLE_KEY: string;
  readonly CLERK_SECRET_KEY: string;

  /* Google reCAPTCHA v2 checkbox on the developer submit form. Without the secret, only local dev can submit. */
  readonly PUBLIC_RECAPTCHA_SITE_KEY?: string;
  readonly RECAPTCHA_SECRET_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
