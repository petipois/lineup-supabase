# Lineup

Lineup is a free submissions platform for indie game festival and showcase organisers. Organisers create an event page in a minute. Developers enter their Steam app ID, the form fills itself in from Steam, and every entry lands on a live board where the organiser accepts or rejects it.

## Features

### For organisers

- **Sign in with Clerk** and create an event. Events are free. Each organiser can run one event for now; trying to create a second opens a waitlist that asks what they'd need from multiple events.
- **Step-by-step event builder** in three steps: event details (title, description, closing date, optional maximum number of games, cover image), about the game (which Steam details to collect), and your questions.
- **Start from a Google Form.** When creating an event (or from the home page's Import a Google Form button), paste a public Google Form link and Lineup copies its title, description and questions into the builder, ready to edit. The form must accept responses without a Google sign-in.
- **Custom questions**, up to 30: short text, long text, URL, pick one, checkboxes and dropdown (2 to 20 options each). A question can be linked to a Steam detail (description, trailer, genres, platforms, release date, developer, publisher, price, website, store page, screenshot) so it fills in automatically.
- **Cover image** for the event page, stored in Supabase Storage.
- **Live curation board** on the manage page: submitted games show as Steam capsules; open one to see every answer and accept or reject it.
- **CSV import in onboarding** (paid plan, switched off for free events by `FREE_PLAN_CSV_IMPORT` in `src/lib/plans.ts`). Right after an event is created, the manage page offers a one-time step to import games collected elsewhere from a CSV (Steam app ID and contact email per row; details come from Steam). Lineup shows what will change before anything is saved. This is the only place the import is offered.
- **CSV export.** Download every submission from the manage page as a spreadsheet, with the contact email, decision and each answer in its own column.
- **Lineup reveal.** The public lineup page stays hidden while submissions are open, then shows every accepted game once they close.
- **Email notifications** (paid plan, switched off for free events by `FREE_PLAN_EMAILS` in `src/lib/plans.ts`): a confirmation email to developers when they submit, a digest to organisers after a set number of new submissions, and an email to developers when their game is approved or declined.

### For developers

- No account needed, free to submit.
- Two-step form: enter a Steam app ID and check the details filled in from Steam, then add a contact email and answer the organiser's questions. reCAPTCHA keeps out bots.

### Public pages

- `/` home page with a how-it-works demo and FAQ
- `/directory` every live event, with submission counts only (which games entered stays private until each lineup reveal)
- `/showcase/{slug}` an event's submission page, with a countdown to the closing date
- `/showcase/{slug}/lineup` the accepted games, after submissions close

## Tech stack

- [Astro](https://astro.build) 7 in server mode, with [Vue](https://vuejs.org) 3 components
- [Supabase](https://supabase.com) for the database (Postgres) and Storage
- [Clerk](https://clerk.com) for organiser sign-in
- [Netlify](https://www.netlify.com) for hosting, with a deploy preview for every pull request
- [GSAP](https://gsap.com) for the home page animations
- Steam store API for game details, Google reCAPTCHA v2 for spam protection, optional Google Analytics 4 behind a consent banner

## Project structure

```text
public/                 icons, og image, llms.txt, web manifest
src/
  components/           Vue components (event builder, submission form, manage board, CSV tools…)
  layouts/Base.astro    page shell, SEO tags, analytics consent
  lib/                  Supabase access, Steam lookup, Google Form import, question types, CSV
  middleware.ts         Clerk middleware
  pages/                routes; pages/api/ holds the server endpoints
supabase/migrations/    SQL migrations, run by hand (see below)
```

## Getting started

Requires Node 22.23.4 or later.

```sh
npm install
npm run dev        # http://localhost:4321
```

| Command           | Action                                  |
| :---------------- | :-------------------------------------- |
| `npm run dev`     | Start the local dev server              |
| `npm run build`   | Build the site to `./dist/`             |
| `npm run preview` | Preview the build locally               |

### Environment variables

Put these in a `.env` file locally, and in Netlify's environment settings for the live site. Server values are read when a request runs, not at build time, so changing them in Netlify takes effect without a rebuild.

| Variable | Required | What it's for |
| :------- | :------- | :------------ |
| `PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anon key (browser-safe, limited by row level security) |
| `SUPABASE_SERVICE_KEY` | Yes | Supabase service role key, server only |
| `PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes | Clerk publishable key |
| `CLERK_SECRET_KEY` | Yes | Clerk secret key |
| `PUBLIC_RECAPTCHA_SITE_KEY` | No | reCAPTCHA v2 site key; the captcha is skipped when unset |
| `RECAPTCHA_SECRET_KEY` | No | reCAPTCHA v2 secret key |
| `PUBLIC_GA_MEASUREMENT_ID` | No | Google Analytics 4 ID (`G-XXXXXXX`); analytics is off when unset |

### Database

The app uses three tables, `lineup_events`, `lineup_submissions` and `lineup_waitlist`, plus a public Storage bucket, `event-images`.

Migrations in `supabase/migrations/` are **run manually**: open each new file in the Supabase SQL editor and run it, in date order. They are written to be safe to run more than once. Pull requests that add a migration say so in their description.

## Deploys

Netlify builds `master` to the live site. Every pull request gets a preview at `https://deploy-preview-<PR number>--indielineup.netlify.app`. Organiser pages need a Clerk sign-in, so check those on the preview with your own account.
