import { FEEDBACK_FROM, isEmail, type Email } from './email';

/* The contact form: checks a message and turns it into an email to the Lineup team. */

export const CONTACT_TOPICS = {
  organiser: 'Running an event',
  developer: 'Submitting a game',
  bug: 'Something is broken',
  privacy: 'Privacy or deleting my data',
  other: 'Something else',
} as const;
export type ContactTopic = keyof typeof CONTACT_TOPICS;

export const MESSAGE_MAX = 4000;
/** A person takes longer than this to fill in the form; bots that post at once are dropped. */
export const MIN_FILL_MS = 3000;

export type ContactMessage = { name: string; email: string; topic: ContactTopic; message: string; page: string | null };

export type ContactCheck =
  | { ok: true; message: ContactMessage }
  /** spam: answer "sent" so a bot learns nothing, but send no email. */
  | { ok: false; spam: true }
  | { ok: false; spam: false; error: string };

export function checkContact(input: Record<string, unknown>, now = Date.now()): ContactCheck {
  // Honeypot: a field people never see. Anything typed in it came from a bot.
  if (String(input.website ?? '').trim()) return { ok: false, spam: true };
  // Time trap: the page puts the time it was opened in the form.
  const started = Number(input.started);
  if (!Number.isFinite(started) || now - started < MIN_FILL_MS) return { ok: false, spam: true };

  const name = String(input.name ?? '').trim().replace(/\s+/g, ' ');
  const email = String(input.email ?? '').trim().toLowerCase();
  const topic = String(input.topic ?? 'other');
  const message = String(input.message ?? '').trim();
  const page = String(input.page ?? '').trim().slice(0, 300) || null;

  const fail = (error: string) => ({ ok: false as const, spam: false as const, error });
  if (!name) return fail('Add your name.');
  if (name.length > 100) return fail('Keep your name under 100 characters.');
  if (!isEmail(email)) return fail('Enter a valid email so we can reply.');
  if (!(topic in CONTACT_TOPICS)) return fail('Pick what your message is about.');
  if (message.length < 10) return fail('Your message is a little short. Tell us a bit more.');
  if (message.length > MESSAGE_MAX) return fail(`Keep your message under ${MESSAGE_MAX} characters.`);
  // Link-stuffed messages are almost always spam.
  if ((message.match(/https?:\/\//gi) ?? []).length > 5) return { ok: false, spam: true };

  return { ok: true, message: { name, email, topic: topic as ContactTopic, message, page } };
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** To the Lineup team, from the feedback address. Replying writes straight back to the sender. */
export function contactEmail(to: string, m: ContactMessage, o: { site: string; signedIn: boolean }): Email {
  const topic = CONTACT_TOPICS[m.topic];
  const rows: [string, string][] = [
    ['Name', m.name],
    ['Email', m.email],
    ['About', topic],
    ['Signed in', o.signedIn ? 'Yes, as an organiser' : 'No'],
    ...(m.page ? ([['Came from', m.page]] as [string, string][]) : []),
  ];
  const table = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 14px 6px 0;font-size:14px;color:#a9afbc;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;font-size:15px;color:#f4f1ea">${esc(v)}</td></tr>`,
    )
    .join('');
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(topic)}</title></head>
<body style="margin:0;padding:0;background:#0f1115;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0f1115"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#171a21;border:1px solid #2a2f3a;border-radius:16px">
<tr><td style="padding:28px 32px 8px"><img src="${esc(o.site)}/icon-192.png" width="32" height="32" alt="Lineup" style="display:block;border-radius:8px"></td></tr>
<tr><td style="padding:8px 32px 0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#ffb54a;font-weight:600">Contact form</td></tr>
<tr><td style="padding:6px 32px 18px;font-size:22px;font-weight:700;color:#f4f1ea">${esc(m.name)} sent a message</td></tr>
<tr><td style="padding:0 32px 18px"><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%">${table}</table></td></tr>
<tr><td style="padding:0 32px 24px"><div style="background:#0f1115;border:1px solid #2a2f3a;border-radius:10px;padding:16px;font-size:15px;line-height:1.6;color:#f4f1ea;white-space:pre-wrap">${esc(m.message)}</div></td></tr>
<tr><td style="padding:0 32px 28px;font-size:13px;color:#a9afbc">Reply to this email to write to ${esc(m.name)} directly. Sent by the contact form on Lineup.</td></tr>
</table></td></tr></table></body></html>`;
  return {
    to,
    from: FEEDBACK_FROM,
    replyTo: m.email,
    subject: `Contact: ${topic} from ${m.name}`,
    html,
    text: `${m.name} sent a message through the Lineup contact form.\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${m.message}\n\nReply to this email to write to them directly.`,
  };
}
