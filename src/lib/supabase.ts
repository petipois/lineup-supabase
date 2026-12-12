import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  PUBLIC_SUPABASE_ANON_KEY,
  PUBLIC_SUPABASE_URL,
  PUBLIC_RECAPTCHA_SITE_KEY,
  RECAPTCHA_SECRET_KEY,
  SUPABASE_SERVICE_KEY,
} from 'astro:env/server';
import { fetchSteam, isSteamField, parseAppId, type SteamField } from './steam';
import { answerText, cleanOptions, isChoiceType, type Answer, type QuestionType } from './questions';
import { submissionCap } from './plans';

// Read from the server's environment when a request runs (astro:env), not baked in at build time.

/* ───────────── clients ───────────── */

let adminClient: SupabaseClient | undefined;
/** Created on first use, so a page that never touches the database can't fail because of it. */
function getAdmin() {
  adminClient ??= createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
  return adminClient;
}

/** Service-role client. Server only. Bypasses RLS, so always check ownership in code first. */
export const admin = new Proxy({} as SupabaseClient, {
  get(_, prop) {
    const client = getAdmin();
    const value = Reflect.get(client, prop, client);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

/** Safe to send to the browser: the anon key only allows what row level security allows. */
export const publicConfig = { supabaseUrl: PUBLIC_SUPABASE_URL, anonKey: PUBLIC_SUPABASE_ANON_KEY };
export const recaptchaSiteKey = PUBLIC_RECAPTCHA_SITE_KEY;

/* ───────────── types ───────────── */

export type { QuestionType };
/** `steam` links a question to a Steam detail, so the developer's form fills it in.
    `options` is set for choice types (pick one, checkboxes, dropdown). */
export type Question = { id: string; label: string; type: QuestionType; required: boolean; steam?: SteamField | null; options?: string[] };
/** The shape the Vue form expects. */
export type Field = { id: string; label: string; kind: QuestionType; required: boolean; steam: SteamField | null; options: string[] };

export type PublicSubmission = {
  id: string;
  game_name: string;
  developers: string | null;
  header_image: string | null;
  status: 'pending' | 'accepted' | 'rejected';
};

/** Columns anyone may read. Never add dev_email or answers here. */
export const PUBLIC_SUBMISSION_COLUMNS = 'id, game_name, developers, header_image, status';

/* ───────────── events ───────────── */

/** A non-draft event by slug. Public. */
export async function getLiveEvent(slug: string | undefined) {
  if (!slug) return null;
  const { data } = await admin
    .from('lineup_events')
    .select('*')
    .eq('slug', slug)
    .neq('status', 'draft')
    .maybeSingle();
  return data;
}

/** The event only if the signed-in Clerk user owns it. */
export async function getOwnedEvent(slug: string, userId: string | null | undefined) {
  if (!userId) return null;
  const { data } = await admin.from('lineup_events').select('*').eq('slug', slug).eq('owner_id', userId).maybeSingle();
  return data;
}

/** Every event the signed-in Clerk user owns, newest first, with submission counts. */
export async function getOwnedEvents(userId: string | null | undefined) {
  if (!userId) return [];
  const { data: events } = await admin.from('lineup_events').select('*').eq('owner_id', userId);
  const list = events ?? [];
  const ids = list.map((e) => e.id);
  const { data: subs } = ids.length
    ? await admin.from('lineup_submissions').select('event_id, status').in('event_id', ids)
    : { data: [] as { event_id: string; status: string }[] };

  return list
    .map((e) => {
      const mine = (subs ?? []).filter((s) => s.event_id === e.id);
      return {
        ...e,
        total: mine.length,
        pending: mine.filter((s) => s.status === 'pending').length,
        accepted: mine.filter((s) => s.status === 'accepted').length,
      };
    })
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
}

/** Public directory: every live (non-draft) event with its submission count only.
    Open events first, closing soonest; then closed events, most recent first.
    Never returns which games entered. */
export async function getDirectoryEvents() {
  const { data: events } = await admin
    .from('lineup_events')
    .select('id, slug, title, description, closes_at, status, max_submissions, image_path, created_at')
    .neq('status', 'draft');
  const list = events ?? [];
  const ids = list.map((e) => e.id);
  const { data: subs } = ids.length
    ? await admin.from('lineup_submissions').select('event_id').in('event_id', ids)
    : { data: [] as { event_id: string }[] };
  const counts = new Map<string, number>();
  for (const s of subs ?? []) counts.set(s.event_id, (counts.get(s.event_id) ?? 0) + 1);

  const time = (iso: string | null) => (iso ? new Date(iso).getTime() : Infinity);
  return list
    .map((e) => ({ ...e, total: counts.get(e.id) ?? 0, closed: isClosed(e), imageUrl: eventImageUrl(e) }))
    .sort((a, b) => {
      if (a.closed !== b.closed) return a.closed ? 1 : -1;
      if (!a.closed) return time(a.closes_at) - time(b.closes_at);
      return String(b.closes_at ?? b.created_at ?? '').localeCompare(String(a.closes_at ?? a.created_at ?? ''));
    });
}

/** Organisers can run one event for now; wanting more puts them on the waitlist. */
export const MAX_EVENTS_PER_ORGANISER = 1;

export async function countOwnedEvents(userId: string) {
  const { count } = await admin.from('lineup_events').select('id', { count: 'exact', head: true }).eq('owner_id', userId);
  return count ?? 0;
}

export const WAITLIST_OPTIONS = {
  events_per_year: ['2', '3-5', '6-10', '10+'],
  price_per_event: ['0', '1-10', '10-20', '20-30', '30+'],
  billing: ['per_event', 'yearly', 'either'],
} as const;

/** Saves (or updates) the organiser's waitlist answers. */
export async function joinWaitlist(
  userId: string,
  input: { email: unknown; events_per_year: unknown; price_per_event: unknown; billing: unknown; notes: unknown },
) {
  const email = String(input.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { ok: false as const, error: 'Enter a valid email.' };
  const pick = <T extends readonly string[]>(v: unknown, allowed: T) => (allowed.includes(v as string) ? (v as T[number]) : null);
  const row = {
    user_id: userId,
    email,
    events_per_year: pick(input.events_per_year, WAITLIST_OPTIONS.events_per_year),
    price_per_event: pick(input.price_per_event, WAITLIST_OPTIONS.price_per_event),
    billing: pick(input.billing, WAITLIST_OPTIONS.billing),
    notes: String(input.notes ?? '').trim().slice(0, 2000) || null,
    current_events: await countOwnedEvents(userId),
  };
  if (!row.events_per_year || !row.price_per_event || !row.billing) return { ok: false as const, error: 'Please answer each question.' };
  const existing = await getWaitlistEntry(userId);
  const { error } = await admin.from('lineup_waitlist').upsert(row, { onConflict: 'user_id' });
  if (error) {
    console.error('[waitlist] save failed', error);
    return { ok: false as const, error: 'Could not save your answers. Please try again.' };
  }
  return {
    ok: true as const,
    entry: row,
    updated: !!existing,
  };
}

/** The organiser's waitlist entry, if they have joined. */
export async function getWaitlistEntry(userId: string) {
  const { data } = await admin.from('lineup_waitlist').select('*').eq('user_id', userId).maybeSingle();
  return data;
}

/** True when the signed-in Clerk user owns this event. */
export function isOwner(event: { owner_id: string | null }, userId: string | null | undefined) {
  return !!userId && event.owner_id === userId;
}

/** True when submissions have closed by date. Capacity is still enforced by the DB trigger. */
export function isClosed(event: { closes_at: string | null; status: string }) {
  if (event.status === 'closed') return true;
  return !!event.closes_at && new Date(event.closes_at).getTime() <= Date.now();
}

/** True while an optional opening date is still ahead. Blank means the event opened when it was created. */
export function notOpenYet(event: { opens_at?: string | null }) {
  return !!event.opens_at && new Date(event.opens_at).getTime() > Date.now();
}

/** Questions stored on the event, in the shape the submit form expects. */
export function getFields(event: { questions: Question[] | null }): Field[] {
  return (event.questions ?? []).map((q) => ({
    id: q.id,
    label: q.label,
    kind: q.type,
    required: q.required,
    steam: isChoiceType(q.type) ? null : isSteamField(q.steam) ? q.steam : null,
    options: isChoiceType(q.type) ? cleanOptions(q.options) : [],
  }));
}

/* ───────────── event images ───────────── */

/** Public Storage bucket for event cover images. Files sit under `<event id>/`. */
export const EVENT_IMAGE_BUCKET = 'event-images';
// Kept small so images stay well inside Supabase's free storage and bandwidth; the browser shrinks big photos to 1600px WebP first.
export const EVENT_IMAGE_MAX_BYTES = 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

/** Public URL of an event's cover image, or null when it has none. */
export function eventImageUrl(event: { image_path?: string | null }) {
  if (!event.image_path) return null;
  return admin.storage.from(EVENT_IMAGE_BUCKET).getPublicUrl(event.image_path).data.publicUrl;
}

/** Organiser only: upload a new cover image for an event they own and drop the old one. */
export async function setEventImage(userId: string | null | undefined, slug: string, file: File) {
  const event = await getOwnedEvent(slug, userId);
  if (!event) return { ok: false as const, status: 404, error: 'Event not found' };
  const ext = IMAGE_TYPES[file.type];
  if (!ext) return { ok: false as const, status: 400, error: 'Use a JPG, PNG, WebP or GIF image.' };
  if (file.size > EVENT_IMAGE_MAX_BYTES) return { ok: false as const, status: 400, error: 'Images can be up to 1 MB.' };

  // A new name each time, so browsers and the CDN never show a stale image.
  const path = `${event.id}/${crypto.randomUUID()}.${ext}`;
  const bucket = admin.storage.from(EVENT_IMAGE_BUCKET);
  const { error } = await bucket.upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
  if (error) {
    console.error('[event image] upload failed', error);
    return { ok: false as const, status: 500, error: 'Could not upload the image.' };
  }
  const { error: dbError } = await admin.from('lineup_events').update({ image_path: path }).eq('id', event.id);
  if (dbError) {
    await bucket.remove([path]);
    console.error('[event image] save failed', dbError);
    return { ok: false as const, status: 500, error: 'Could not save the image.' };
  }
  if (event.image_path) await bucket.remove([event.image_path]);
  return { ok: true as const, url: eventImageUrl({ image_path: path })! };
}

/** Organiser only: remove an event's cover image. */
export async function removeEventImage(userId: string | null | undefined, slug: string) {
  const event = await getOwnedEvent(slug, userId);
  if (!event) return false;
  if (!event.image_path) return true;
  const { error } = await admin.from('lineup_events').update({ image_path: null }).eq('id', event.id);
  if (error) return false;
  await admin.storage.from(EVENT_IMAGE_BUCKET).remove([event.image_path]);
  return true;
}

/* ───────────── submissions ───────────── */

/** Public board data: safe columns only. */
export async function getPublicSubmissions(eventId: string, status?: PublicSubmission['status']) {
  let q = admin.from('lineup_submissions').select(PUBLIC_SUBMISSION_COLUMNS).eq('event_id', eventId);
  if (status) q = q.eq('status', status);
  const { data } = await q.order('created_at', { ascending: status ? true : false });
  return (data ?? []) as PublicSubmission[];
}

/** Public: how many games have been submitted. Names are never sent to the event page. */
export async function countSubmissions(eventId: string) {
  const { count } = await admin.from('lineup_submissions').select('id', { count: 'exact', head: true }).eq('event_id', eventId);
  return count ?? 0;
}

/** Organiser only: every column, with the contact email and the first answer for the table. */
export async function getRows(eventId: string) {
  const { data } = await admin
    .from('lineup_submissions')
    .select('*')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });
  return (data ?? []).map((s) => ({
    ...s,
    email: s.dev_email as string,
    answer: answerText(Object.values((s.answers ?? {}) as Record<string, Answer>)[0]),
  }));
}

export type SubmittedGame = {
  id: string;
  event: { id: string; slug: string; title: string; owner_id: string | null; notify_every?: number | null; notify_email?: string | null };
  game_name: string;
  header_image: string | null;
  email: string;
};
export type SubmitResult = ({ ok: true } & SubmittedGame) | { ok: false; status: number; error: string };

/** Checks a reCAPTCHA v2 token with Google. Without a secret key, only local dev is let through. */
export async function verifyCaptcha(token: string, ip?: string): Promise<boolean> {
  const secret = RECAPTCHA_SECRET_KEY;
  if (!secret) {
    if (import.meta.env.DEV) {
      console.warn('[captcha] RECAPTCHA_SECRET_KEY is not set: skipping the check in dev.');
      return true;
    }
    return false;
  }
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set('remoteip', ip);
  const res = await fetch('https://www.google.com/recaptcha/api/siteverify', { method: 'POST', body }).catch(() => null);
  const json = await res?.json().catch(() => null);
  return json?.success === true;
}

/** Organiser only: close submissions now, or set a new closing time (which reopens a closed event). */
export async function setSchedule(
  userId: string | null | undefined,
  slug: string,
  change: { action: 'close' } | { action: 'reschedule'; closesAt: unknown },
) {
  const fail = (status: number, error: string) => ({ ok: false as const, status, error });
  const event = await getOwnedEvent(slug, userId);
  if (!event) return fail(404, 'Event not found');

  let update: { status: 'open' | 'closed'; closes_at: string };
  if (change.action === 'close') {
    if (isClosed(event)) return fail(400, 'Submissions are already closed.');
    // closes_at moves to now too, so the countdown, directory order and DB trigger all agree.
    update = { status: 'closed', closes_at: new Date().toISOString() };
  } else {
    const closes = new Date(String(change.closesAt ?? ''));
    if (isNaN(closes.getTime())) return fail(400, 'Choose a valid closing date.');
    if (closes.getTime() <= Date.now() + 60_000) return fail(400, 'The closing date must be in the future.');
    update = { status: 'open', closes_at: closes.toISOString() };
  }

  const { error } = await admin.from('lineup_events').update(update).eq('id', event.id);
  if (error) {
    console.error('[schedule] update failed', error);
    return fail(500, 'Could not update the event.');
  }
  return { ok: true as const, ...update };
}

/** Public submit: validates everything server side. Restrictions are also enforced by a DB trigger. */
export async function submitGame(input: {
  slug: string;
  steam: string;
  email: string;
  answers: Record<string, unknown>;
  captcha: string;
  ip?: string;
  /** The signed-in Clerk user, if any. Organisers can't enter games into their own event. */
  userId?: string | null;
}): Promise<SubmitResult> {
  const fail = (status: number, error: string): SubmitResult => ({ ok: false, status, error });

  // Bots first, before any database or Steam work.
  if (!(await verifyCaptcha(input.captcha, input.ip))) return fail(400, 'Please confirm you are not a robot.');

  const event = await getLiveEvent(input.slug);
  if (!event) return fail(404, 'Event not found');
  if (isOwner(event, input.userId)) return fail(403, "You run this event, so you can't submit a game to it.");
  if (notOpenYet(event)) return fail(403, "Submissions haven't opened yet. Try again once they open.");

  // Free events take up to 500 games, whatever max the organiser set.
  if ((await countSubmissions(event.id)) >= submissionCap(event.max_submissions))
    return fail(403, 'This event is full and is not taking more games.');

  const email = (input.email ?? '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'Enter a valid contact email.');

  const appId = parseAppId(input.steam ?? '');
  if (!appId) return fail(400, 'Enter your Steam app ID (numbers only).');

  // Never trust game details from the browser: fetch them again on the server.
  const game = await fetchSteam(appId);
  if (!game) return fail(404, 'We could not find that app ID on Steam.');
  const { details, ...gameColumns } = game;

  // Keep only answers to this event's questions. A Steam-linked question left blank
  // takes the Steam value; anything Steam doesn't have, the developer must answer.
  // Choice answers must be one of the organiser's options.
  const answers: Record<string, Answer> = {};
  for (const q of (event.questions ?? []) as Question[]) {
    if (isChoiceType(q.type)) {
      const options = cleanOptions(q.options);
      const raw = input.answers?.[q.id];
      const picked = (Array.isArray(raw) ? raw : [raw]).map((v) => String(v ?? '').trim()).filter(Boolean);
      if (picked.some((v) => !options.includes(v))) return fail(400, `Pick an answer from the list for "${q.label}".`);
      if (q.type !== 'checkboxes' && picked.length > 1) return fail(400, `Pick one answer for "${q.label}".`);
      if (q.required && !picked.length) return fail(400, `"${q.label}" is required.`);
      if (picked.length) answers[q.id] = q.type === 'checkboxes' ? options.filter((o) => picked.includes(o)) : picked[0];
      continue;
    }
    let v = String(input.answers?.[q.id] ?? '').trim().slice(0, 2000);
    if (!v && isSteamField(q.steam)) v = details[q.steam] ?? '';
    if (q.required && !v) return fail(400, `"${q.label}" is required.`);
    if (v) answers[q.id] = v;
  }

  const { data: inserted, error } = await admin
    .from('lineup_submissions')
    .insert({ event_id: event.id, ...gameColumns, dev_email: email, answers })
    .select('id')
    .single();

  if (error) {
    if (error.code === '23505') return fail(409, 'This game has already been submitted.');
    // Raised by the lineup_check_submission trigger (closed, full, not open yet).
    if (error.code === 'P0001') return fail(403, error.message);
    return fail(500, 'Could not save your submission.');
  }
  return { ok: true, id: inserted.id, event, game_name: gameColumns.game_name, header_image: gameColumns.header_image ?? null, email };
}

export type DecidedSubmission = {
  id: string;
  game_name: string;
  header_image: string | null;
  dev_email: string;
  /** The status before this change. */
  previous: 'pending' | 'accepted' | 'rejected';
  /** False when the submission already had the new status, so nothing changed. */
  changed: boolean;
  event: { slug: string; title: string };
};

/** Organiser only: set a decision. The signed-in user must own the submission's event. */
export async function setStatus(userId: string | null | undefined, id: string, status: 'pending' | 'accepted' | 'rejected') {
  if (!userId) return null;
  const { data: sub } = await admin
    .from('lineup_submissions')
    .select('id, game_name, header_image, dev_email, status, lineup_events!inner(owner_id, slug, title)')
    .eq('id', id)
    .maybeSingle();
  const ev = sub?.lineup_events as unknown as { owner_id: string | null; slug: string; title: string } | undefined;
  if (!sub || !ev || !isOwner(ev, userId)) return null;

  // Only changes a row whose status differs, so two requests at once can't both count as the change
  // (and both email the developer). `changed` is false when it already had this status.
  const { data: updated, error } = await admin
    .from('lineup_submissions')
    .update({ status })
    .eq('id', id)
    .neq('status', status)
    .select('id');
  if (error) return null;
  return {
    changed: (updated?.length ?? 0) > 0,
    id: sub.id,
    game_name: sub.game_name,
    header_image: sub.header_image ?? null,
    dev_email: sub.dev_email,
    previous: sub.status,
    event: { slug: ev.slug, title: ev.title },
  } as DecidedSubmission;
}
