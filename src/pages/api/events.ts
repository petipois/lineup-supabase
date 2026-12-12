import type { APIRoute } from 'astro';
import { admin, countOwnedEvents, MAX_EVENTS_PER_ORGANISER } from '../../lib/supabase';
import { isSteamField } from '../../lib/steam';
import { FREE_MAX_SUBMISSIONS } from '../../lib/plans';
import { cleanOptions, isChoiceType, isQuestionType, MAX_QUESTIONS, MIN_OPTIONS } from '../../lib/questions';

export const prerender = false;

const fail = (error: string, status = 400) => Response.json({ error }, { status });

// Organiser only: create an event owned by the signed-in Clerk user. Free, live straight away.
export const POST: APIRoute = async ({ request, locals }) => {
  const { userId } = locals.auth();
  if (!userId) return fail('Sign in to create an event.', 401);

  // One event per organiser for now. The form shows the waitlist instead; this is the backstop.
  if ((await countOwnedEvents(userId)) >= MAX_EVENTS_PER_ORGANISER) {
    return Response.json({ error: 'You already have an event. Multiple events are coming soon.', code: 'event_limit' }, { status: 403 });
  }

  const b = await request.json().catch(() => null);
  if (!b) return fail('Bad request');

  const title = String(b.title ?? '').trim();
  const description = String(b.description ?? '').trim();
  if (title.length < 3 || title.length > 80) return fail('Title must be 3 to 80 characters.');
  if (description.length > 600) return fail('Description is too long.');

  const questions = (Array.isArray(b.questions) ? b.questions : [])
    .map((q: any) => {
      const type = isQuestionType(q?.type) ? q.type : 'text';
      const choice = isChoiceType(type);
      return {
        label: String(q?.label ?? '').trim().slice(0, 200),
        type,
        required: q?.required === true,
        // Choice questions are answered by the developer, never filled from Steam.
        steam: !choice && isSteamField(q?.steam) ? q.steam : null,
        ...(choice ? { options: cleanOptions(q?.options) } : {}),
      };
    })
    .filter((q: { label: string }) => q.label)
    .slice(0, MAX_QUESTIONS)
    .map((q: object, i: number) => ({ id: `q${i + 1}`, ...q }));

  const thin = questions.find((q: { options?: string[] }) => q.options && q.options.length < MIN_OPTIONS);
  if (thin) return fail(`"${thin.label}" needs at least ${MIN_OPTIONS} options.`);

  const max = b.max_submissions ? parseInt(String(b.max_submissions), 10) : null;
  if (max !== null && (!(max >= 1) || max > FREE_MAX_SUBMISSIONS)) return fail(`Max submissions must be 1 to ${FREE_MAX_SUBMISSIONS} on the free plan.`);
  // Every event needs a closing date: it drives the countdown and when the lineup is revealed.
  if (!b.closes_at) return fail('Add a closing date for submissions.');
  const closes = new Date(b.closes_at);
  if (isNaN(closes.getTime())) return fail('Invalid closing date.');
  if (closes.getTime() <= Date.now()) return fail('The closing date must be in the future.');
  // Optional: blank opens straight away. Before it, the event page hides the submit button and submitGame refuses entries.
  let opens: Date | null = null;
  if (b.opens_at) {
    opens = new Date(b.opens_at);
    if (isNaN(opens.getTime())) return fail('Invalid opening date.');
    if (opens.getTime() <= Date.now()) return fail('The opening date must be in the future, or leave it blank to open now.');
    if (opens.getTime() >= closes.getTime()) return fail('Submissions must open before they close.');
  }

  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'event';
  const slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;

  const { data: event, error } = await admin
    .from('lineup_events')
    .insert({
      slug,
      title,
      description,
      questions,
      max_submissions: max,
      opens_at: opens ? opens.toISOString() : null,
      closes_at: closes.toISOString(),
      allow_released: b.allow_released !== false,
      status: 'open',
      owner_id: userId,
    })
    .select('slug')
    .single();
  if (error || !event) {
    console.error('[events] insert failed', error);
    return fail(`Could not create the event: ${error?.message ?? 'unknown error'}`, 500);
  }

  // ?welcome=1 opens the post-create onboarding (CSV import of submissions collected elsewhere).
  return Response.json({ url: `/showcase/${event.slug}/manage?welcome=1` });
};
