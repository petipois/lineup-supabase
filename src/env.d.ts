/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />
/// <reference types="@clerk/astro/env" />

/*
 * Astro.locals for the signed-in organiser comes from Clerk (the reference above):
 *   const { userId } = Astro.locals.auth();          // null when signed out
 *   const user = await Astro.locals.currentUser();   // full Clerk User, or null
 *
 * Environment variables are declared in astro.config.mjs (env.schema) and imported
 * from 'astro:env/server', which Astro types automatically. They are read when a
 * request runs, so Netlify's runtime values are used, not whatever the build saw.
 */
