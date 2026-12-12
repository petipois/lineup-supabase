/* Pre-written emails the organiser sends from their own mail app on the free plan, which sends
   no emails through Resend. Same wording as the paid plan's approve and kind reject emails
   (src/lib/email.ts), written in the organiser's voice. Safe to import in the browser. */

export type DevMailInfo = { to: string; game: string; event: string; eventUrl: string };

const mailto = (to: string, subject: string, body: string) =>
  `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

/** Opens an approval email to the developer. */
export function approvalMailto(m: DevMailInfo) {
  return mailto(
    m.to,
    `${m.game} has been approved for ${m.event}`,
    [
      'Hi,',
      `Thank you for submitting! Your game ${m.game} has been approved for ${m.event}.`,
      `We'll be in touch with any next steps. Congratulations, and good luck with the showcase.`,
      `View the event: ${m.eventUrl}`,
      `Best wishes,\nThe ${m.event} team`,
    ].join('\n\n'),
  );
}

/** Opens a kind rejection email to the developer. */
export function rejectionMailto(m: DevMailInfo) {
  return mailto(
    m.to,
    `An update on ${m.game} for ${m.event}`,
    [
      'Hi,',
      `Thank you for sending ${m.game} to ${m.event}. We know how much work goes into making a game, and we are grateful you shared yours with us.`,
      `We received more great games than we have room for, and unfortunately ${m.game} was not selected for this event. This is not a judgement on the quality of your work.`,
      `We hope you will keep building, and submit to future events. Best of luck with ${m.game}.`,
      `Best wishes,\nThe ${m.event} team`,
    ].join('\n\n'),
  );
}
