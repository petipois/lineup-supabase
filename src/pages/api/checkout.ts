import type { APIRoute } from 'astro';
import { admin } from '../../lib/supabase';

export const prerender = false;

const kinds = ['text', 'longtext', 'url'];
const fail = (error: string, status = 400) => Response.json({ error }, { status });

// Create an unpaid event, then start a Stripe test checkout for it.
export const POST: APIRoute = async ({ request, url }) => {
  const b = await request.json().catch(() => null);
  if (!b) return fail('Bad request');

  const title = String(b.title ?? '').trim();
  const description = String(b.description ?? '').trim();
  if (title.length < 3 || title.length > 80) return fail('Title must be 3 to 80 characters.');
  if (description.length > 600) return fail('Description is too long.');

  const questions = (Array.isArray(b.questions) ? b.questions : [])
    .map((q: any, i: number) => ({
      id: `q${i + 1}`,
      label: String(q?.label ?? '').trim().slice(0, 200),
      type: kinds.includes(q?.type) ? q.type : 'text',
      required: q?.required === true,
    }))
    .filter((q: { label: string }) => q.label)
    .slice(0, 12);

  const max = b.max_submissions ? parseInt(String(b.max_submissions), 10) : null;
  if (max !== null && (!(max >= 1) || max > 5000)) return fail('Max submissions must be 1 to 5000.');
  const closes = b.closes_at ? new Date(b.closes_at) : null;
  if (closes && isNaN(closes.getTime())) return fail('Invalid closing date.');

  // Dev shortcut: SKIP_PAYMENT=true creates the event as already paid and skips Stripe.
  const skip = import.meta.env.SKIP_PAYMENT === 'true';
  const key = import.meta.env.STRIPE_SECRET_KEY;
  if (!skip && !key) return fail('STRIPE_SECRET_KEY is not set.', 500);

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
      closes_at: closes ? closes.toISOString() : null,
      allow_released: b.allow_released !== false,
      status: 'open',
      paid: skip,
      stripe_session_id: skip ? `bypass_${crypto.randomUUID()}` : null,
    })
    .select('id, stripe_session_id')
    .single();
  if (error || !event) {
    console.error('[checkout] insert failed', error);
    return fail(`Could not create the event: ${error?.message ?? 'unknown error'}`, 500);
  }

  if (skip) return Response.json({ url: `/new/success?session_id=${event.stripe_session_id}` });

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      mode: 'payment',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'gbp',
      'line_items[0][price_data][unit_amount]': '2900',
      'line_items[0][price_data][product_data][name]': `Lineup event pass: ${title}`,
      client_reference_id: event.id,
      'metadata[event_id]': event.id,
      success_url: `${url.origin}/new/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${url.origin}/new`,
    }),
  });
  const session = await res.json();
  if (!res.ok || !session.url) return fail('Stripe checkout failed to start.', 502);

  await admin.from('lineup_events').update({ stripe_session_id: session.id }).eq('id', event.id);
  return Response.json({ url: session.url });
};