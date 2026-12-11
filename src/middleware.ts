import { clerkMiddleware } from '@clerk/astro/server';

// Clerk adds Astro.locals.auth() to every request. Organisers sign in with Clerk;
// developers never need an account. Each organiser page and route checks auth itself.
export const onRequest = clerkMiddleware();
