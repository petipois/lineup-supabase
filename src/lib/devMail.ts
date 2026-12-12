/* Pre-written emails the organiser sends from their own mail app on the free plan, which sends
   no emails through Resend. Organisers can change the wording under Email templates on the
   manage page; it is kept in their browser (localStorage), per event. The defaults use the same
   wording as the paid plan's approve and kind reject emails (src/lib/email.ts). Browser only. */

export type Kind = 'approve' | 'reject';
export type Template = { subject: string; body: string };
export type Templates = Record<Kind, Template>;
export type DevMailInfo = { to: string; game: string; event: string; developer: string; eventUrl: string };

/** The placeholders organisers can type, and what each is replaced with. */
export const PLACEHOLDERS: { tag: string; label: string; pick: (m: DevMailInfo) => string }[] = [
  { tag: '{game}', label: 'game title', pick: (m) => m.game },
  { tag: '{event}', label: 'event name', pick: (m) => m.event },
  { tag: '{developer}', label: 'developer name', pick: (m) => m.developer },
  { tag: '{event_link}', label: 'link to the event page', pick: (m) => m.eventUrl },
];

export const DEFAULT_TEMPLATES: Templates = {
  approve: {
    subject: '{game} has been approved for {event}',
    body: [
      'Hi {developer},',
      'Thank you for submitting! Your game {game} has been approved for {event}.',
      "We'll be in touch with any next steps. Congratulations, and good luck with the showcase.",
      'View the event: {event_link}',
      'Best wishes,\nThe {event} team',
    ].join('\n\n'),
  },
  reject: {
    subject: 'An update on {game} for {event}',
    body: [
      'Hi {developer},',
      'Thank you for sending {game} to {event}. We know how much work goes into making a game, and we are grateful you shared yours with us.',
      'We received more great games than we have room for, and unfortunately {game} was not selected for this event. This is not a judgement on the quality of your work.',
      'We hope you will keep building, and submit to future events. Best of luck with {game}.',
      'Best wishes,\nThe {event} team',
    ].join('\n\n'),
  },
};

const key = (eventId: string) => `lineup:email-templates:${eventId}`;

/** The event's templates from this browser, with the defaults for anything left empty. */
export function loadTemplates(eventId: string): Templates {
  let saved: Partial<Record<Kind, Partial<Template>>> = {};
  try {
    saved = JSON.parse(localStorage.getItem(key(eventId)) ?? '{}') ?? {};
  } catch {
    /* No storage or bad JSON: use the defaults. */
  }
  const pick = (k: Kind, f: keyof Template) => {
    const v = saved[k]?.[f];
    return typeof v === 'string' && v.trim() ? v : DEFAULT_TEMPLATES[k][f];
  };
  return {
    approve: { subject: pick('approve', 'subject'), body: pick('approve', 'body') },
    reject: { subject: pick('reject', 'subject'), body: pick('reject', 'body') },
  };
}

/** Saves the event's templates in this browser. Returns false if the browser won't store them. */
export function saveTemplates(eventId: string, t: Templates): boolean {
  try {
    localStorage.setItem(key(eventId), JSON.stringify(t));
    return true;
  } catch {
    return false;
  }
}

const fill = (text: string, m: DevMailInfo) => PLACEHOLDERS.reduce((s, p) => s.split(p.tag).join(p.pick(m)), text);

/** A mailto: link that opens the email in the organiser's mail app. */
export function devMailto(eventId: string, kind: Kind, m: DevMailInfo) {
  const t = loadTemplates(eventId)[kind];
  return `mailto:${encodeURIComponent(m.to)}?subject=${encodeURIComponent(fill(t.subject, m))}&body=${encodeURIComponent(fill(t.body, m))}`;
}
