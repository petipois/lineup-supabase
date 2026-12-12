import { EMAIL_FROM, RESEND_API_KEY } from 'astro:env/server';

/* Emails sent through Resend (https://resend.com). Server only.
   Without RESEND_API_KEY nothing is sent: each email is logged instead, so local dev
   and previews without the key keep working. A failed email never fails the request
   that triggered it. */

export const DEFAULT_FROM = 'Lineup <submissions@lineup.ludumlanding.com>';
export const FEEDBACK_FROM = 'Lineup feedback <feedback@lineup.ludumlanding.com>';

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Overrides the sender, e.g. the feedback address for waitlist alerts. */
  from?: string;
  replyTo?: string;
  /** Resend sends at most one email per key in 24 hours, so a repeated request can't email twice. */
  idempotencyKey?: string;
};

export type SendResult = { ok: true; id: string | null } | { ok: false; error: string };

export async function sendEmail(email: Email): Promise<SendResult> {
  if (!RESEND_API_KEY) {
    console.log(`[email] RESEND_API_KEY is not set, not sending "${email.subject}" to ${email.to}`);
    return { ok: false, error: 'RESEND_API_KEY is not set on the server.' };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${RESEND_API_KEY}`,
        'content-type': 'application/json',
        ...(email.idempotencyKey ? { 'idempotency-key': email.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: email.from || EMAIL_FROM || DEFAULT_FROM,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(email.replyTo ? { reply_to: email.replyTo } : {}),
      }),
    });
    const json = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
    if (!res.ok) {
      console.error('[email] Resend refused the email', res.status, json);
      return { ok: false, error: json?.message ?? `Resend answered ${res.status}.` };
    }
    return { ok: true, id: json?.id ?? null };
  } catch (err) {
    console.error('[email] could not reach Resend', err);
    return { ok: false, error: 'Could not reach Resend.' };
  }
}

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;

/* ───────────── templates ───────────── */

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

type Tone = 'amber' | 'ok' | 'muted';
const TONES: Record<Tone, { bg: string; fg: string; label: string }> = {
  amber: { bg: '#2a2010', fg: '#ffb54a', label: '#ffb54a' },
  ok: { bg: '#12301f', fg: '#7ee0a1', label: '#7ee0a1' },
  muted: { bg: '#232834', fg: '#f4f1ea', label: '#a9afbc' },
};

/** The shared look: Lineup logo, a banner with the headline, an optional game capsule,
    body paragraphs and an optional button. Tables and inline styles, so it holds up in
    Gmail, Outlook and Apple Mail. */
function layout(o: {
  site: string;
  preheader: string;
  eyebrow: string;
  headline: string;
  tone: Tone;
  image?: string | null;
  paragraphs: string[];
  button?: { href: string; label: string };
  footer: string;
}) {
  const t = TONES[o.tone];
  const logo = `${o.site}/icon-192.png`;
  const p = o.paragraphs
    .map((html) => html.startsWith('<table') ? `<div style="margin:0 0 16px">${html}</div>` : `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#f4f1ea">${html}</p>`)
    .join('');
  const image = o.image
    ? `<tr><td style="padding:0 32px 24px"><img src="${esc(o.image)}" width="536" alt="" style="display:block;width:100%;max-width:536px;height:auto;border-radius:10px;border:1px solid #2a2f3a"></td></tr>`
    : '';
  const button = o.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 8px"><tr><td style="border-radius:10px;background:#ffb54a"><a href="${esc(o.button.href)}" style="display:inline-block;padding:13px 24px;font-size:16px;font-weight:600;color:#1a1206;text-decoration:none;border-radius:10px">${esc(o.button.label)}</a></td></tr></table>`
    : '';

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${esc(o.headline)}</title></head>
<body style="margin:0;padding:0;background:#0f1115;font-family:Inter,'Segoe UI',Helvetica,Arial,sans-serif;color:#f4f1ea">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0f1115"><tr><td align="center" style="padding:32px 12px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px">
    <tr><td style="padding:0 4px 20px">
      <a href="${esc(o.site)}" style="text-decoration:none;color:#f4f1ea">
        <img src="${logo}" width="36" height="36" alt="" style="vertical-align:middle;border-radius:8px;border:0">
        <span style="vertical-align:middle;margin-left:10px;font-family:'Space Grotesk',Inter,Helvetica,Arial,sans-serif;font-size:24px;font-weight:700;color:#f4f1ea">Lineup</span>
      </a>
    </td></tr>
    <tr><td style="background:#171a21;border:1px solid #2a2f3a;border-radius:16px;overflow:hidden">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="background:${t.bg};padding:32px;border-bottom:4px solid #ffb54a;border-radius:16px 16px 0 0">
          <div style="font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${t.label};margin-bottom:10px">${esc(o.eyebrow)}</div>
          <div style="font-family:'Space Grotesk',Inter,Helvetica,Arial,sans-serif;font-size:28px;line-height:1.25;font-weight:700;color:${t.fg}">${o.headline}</div>
        </td></tr>
        <tr><td style="height:28px;line-height:28px;font-size:0">&nbsp;</td></tr>
        ${image}
        <tr><td style="padding:0 32px 24px">${p}${button}</td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:20px 4px 0;font-size:13px;line-height:1.5;color:#a9afbc">${o.footer}</td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

const strong = (s: string) => `<strong style="color:#ffffff">${esc(s)}</strong>`;
const footerFor = (event: string, site: string) =>
  `You are getting this because a game was submitted to ${esc(event)} on <a href="${esc(site)}" style="color:#ffb54a;text-decoration:none">Lineup</a>. Replies to this email are not read.`;

export type GameInfo = { game: string; event: string; image?: string | null; site: string; eventUrl: string };

/** To the developer, straight after they submit. */
export function submissionReceivedEmail(to: string, g: GameInfo): Email {
  return {
    to,
    subject: `${g.game} has been submitted to ${g.event}`,
    html: layout({
      site: g.site,
      preheader: `Thanks for submitting ${g.game}. The organisers will review it soon.`,
      eyebrow: 'Submission received',
      headline: `${esc(g.game)} has been submitted to ${esc(g.event)}`,
      tone: 'amber',
      image: g.image,
      paragraphs: [
        `Thanks for sending ${strong(g.game)} to ${strong(g.event)}. Your submission is in, and the organisers will review it.`,
        `We will email you at this address as soon as they have made a decision. There is nothing else you need to do for now.`,
      ],
      button: { href: g.eventUrl, label: 'View the event' },
      footer: footerFor(g.event, g.site),
    }),
    text: `${g.game} has been submitted to ${g.event}\n\nThanks for sending ${g.game} to ${g.event}. Your submission is in, and the organisers will review it.\nWe will email you at this address as soon as they have made a decision.\n\nView the event: ${g.eventUrl}`,
  };
}

/** To the developer when the organiser accepts their game. */
export function acceptedEmail(to: string, g: GameInfo): Email {
  return {
    to,
    subject: `${g.game} has been approved for ${g.event}`,
    html: layout({
      site: g.site,
      preheader: `Good news: ${g.game} is in.`,
      eyebrow: 'Approved',
      headline: `${esc(g.game)} has been approved for ${esc(g.event)}`,
      tone: 'ok',
      image: g.image,
      paragraphs: [
        `Thank you for submitting! Your game ${strong(g.game)} has been approved for ${strong(g.event)}.`,
        `The organisers will be in touch with any next steps. Congratulations, and good luck with the showcase.`,
      ],
      button: { href: g.eventUrl, label: 'View the event' },
      footer: footerFor(g.event, g.site),
    }),
    text: `${g.game} has been approved for ${g.event}\n\nThank you for submitting! Your game ${g.game} has been approved for ${g.event}.\nThe organisers will be in touch with any next steps. Congratulations, and good luck with the showcase.\n\nView the event: ${g.eventUrl}`,
  };
}

/** To the developer when the organiser declines their game. Kept kind. */
export function rejectedEmail(to: string, g: GameInfo): Email {
  return {
    to,
    subject: `An update on ${g.game} for ${g.event}`,
    html: layout({
      site: g.site,
      preheader: `Thank you for submitting ${g.game}.`,
      eyebrow: 'Submission update',
      headline: `Thank you for submitting ${esc(g.game)}`,
      tone: 'muted',
      image: g.image,
      paragraphs: [
        `Thank you for sending ${strong(g.game)} to ${strong(g.event)}. We know how much work goes into making a game, and we are grateful you shared yours with us.`,
        `The organisers received more great games than they have room for, and unfortunately ${strong(g.game)} was not selected for this event. This is not a judgement on the quality of your work.`,
        `We hope you will keep building, and submit to future events. Best of luck with ${esc(g.game)}.`,
      ],
      footer: footerFor(g.event, g.site),
    }),
    text: `Thank you for submitting ${g.game}\n\nThank you for sending ${g.game} to ${g.event}. We know how much work goes into making a game, and we are grateful you shared yours with us.\nThe organisers received more great games than they have room for, and unfortunately ${g.game} was not selected for this event. This is not a judgement on the quality of your work.\nWe hope you will keep building, and submit to future events. Best of luck with ${g.game}.`,
  };
}

/** To the organiser every N submissions. */
export function organiserDigestEmail(to: string, d: { event: string; total: number; pending: number; site: string; manageUrl: string }): Email {
  const games = (n: number) => `${n} ${n === 1 ? 'game' : 'games'}`;
  return {
    to,
    subject: `${games(d.pending)} waiting for review in ${d.event}`,
    html: layout({
      site: d.site,
      preheader: `${d.event} now has ${games(d.total)} submitted.`,
      eyebrow: 'Submissions update',
      headline: `${games(d.pending)} waiting for review`,
      tone: 'amber',
      paragraphs: [
        `${strong(d.event)} now has ${strong(String(d.total))} ${d.total === 1 ? 'submission' : 'submissions'}, and ${strong(String(d.pending))} ${d.pending === 1 ? 'is' : 'are'} pending your decision.`,
        `Log in to Lineup to review the games and approve or reject them. Developers are emailed when you decide.`,
      ],
      button: { href: d.manageUrl, label: 'Manage submissions' },
      footer: `You can change how often you get these emails under Notifications on your event's manage page.`,
    }),
    text: `${games(d.pending)} waiting for review\n\n${d.event} now has ${d.total} submissions, and ${d.pending} pending your decision.\nLog in to Lineup to review them: ${d.manageUrl}\n\nChange how often you get these emails under Notifications on your event's manage page.`,
  };
}

const BILLING_LABELS: Record<string, string> = { per_event: 'Per event', yearly: 'Yearly', either: 'Either' };

/** To the Lineup team when an organiser joins (or updates) the waitlist. Replies go to the organiser. */
export function waitlistEmail(
  to: string,
  w: { email: string; events_per_year: string; price_per_event: string; billing: string; notes: string | null; current_events: number; updated: boolean; site: string },
): Email {
  const rows: [string, string][] = [
    ['Email', w.email],
    ['Events per year', w.events_per_year],
    ['Would pay per event', w.price_per_event === '0' ? 'Nothing' : `$${w.price_per_event}`],
    ['Billing', BILLING_LABELS[w.billing] ?? w.billing],
    ['Events on Lineup now', String(w.current_events)],
    ['Notes', w.notes || 'None'],
  ];
  const table = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 14px 8px 0;font-size:14px;color:#a9afbc;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:8px 0;font-size:15px;color:#f4f1ea;white-space:pre-wrap">${esc(v)}</td></tr>`,
    )
    .join('');
  const headline = w.updated ? 'An organiser updated their waitlist answers' : 'Someone joined the waitlist';
  return {
    to,
    from: FEEDBACK_FROM,
    replyTo: w.email,
    subject: `${w.updated ? 'Waitlist updated' : 'New waitlist signup'}: ${w.email}`,
    html: layout({
      site: w.site,
      preheader: `${w.email} wants more events.`,
      eyebrow: 'Waitlist',
      headline: esc(headline),
      tone: 'amber',
      paragraphs: [`<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%">${table}</table>`, `Reply to this email to write to them directly.`],
      footer: 'Sent by Lineup when an organiser fills out the waitlist.',
    }),
    text: `${headline}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nReply to this email to write to them directly.`,
  };
}
