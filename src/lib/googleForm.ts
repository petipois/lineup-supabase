/* Google Form import. Reads a public Google Form's questions from its page so organisers
   can start their Lineup event form from a form they already made.

   There is no official way to read a form without Google sign-in, so this reads the
   FB_PUBLIC_LOAD_DATA_ array that Google embeds in every public form page. It is not a
   documented format: if Google changes it, parseGoogleForm returns null and the organiser
   is asked to fill the form in by hand. Forms that need sign-in (for example, limited to
   one organisation) can't be read this way. */

import { cleanOptions, MIN_OPTIONS, type QuestionType } from './questions';

export type ImportedQuestion = {
  label: string;
  type: QuestionType;
  required: boolean;
  /** Set for pick one, checkboxes and dropdown questions. */
  options?: string[];
  /** Set when the Google question type has no Lineup match and the organiser should check it. */
  note?: string;
};

export type ImportedForm = {
  title: string;
  description: string;
  questions: ImportedQuestion[];
  /** Google questions left out: past Lineup's limit, or not questions (images, videos). */
  skipped: number;
};

export const MAX_QUESTIONS = 12;

// Google's item type ids, as seen in FB_PUBLIC_LOAD_DATA_.
const SHORT = 0, PARAGRAPH = 1, MULTIPLE_CHOICE = 2, DROPDOWN = 3, CHECKBOXES = 4,
  SCALE = 5, HEADER = 6, GRID = 7, SECTION = 8, DATE = 9, TIME = 10, IMAGE = 11,
  VIDEO = 12, FILE = 13, RATING = 18;

const TYPE_NAMES: Record<number, string> = {
  [MULTIPLE_CHOICE]: 'multiple choice',
  [DROPDOWN]: 'dropdown',
  [CHECKBOXES]: 'checkboxes',
  [SCALE]: 'linear scale',
  [GRID]: 'grid',
  [DATE]: 'date',
  [TIME]: 'time',
  [FILE]: 'file upload',
  [RATING]: 'rating',
};

const LINKISH = /\b(link|url|website|site|trailer|video|itch|steam page|store page|press kit|presskit)\b/i;

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Only Google Form links. Returns the URL to fetch, or null. */
export function normaliseFormUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(String(input ?? '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.hostname === 'forms.gle') return url.pathname.length > 1 ? `https://forms.gle${url.pathname}` : null;
  if (url.hostname !== 'docs.google.com') return null;

  // Public link: /forms/d/e/<id>/viewform. Editor link: /forms/d/<id>/edit (its /viewform redirects).
  const pub = url.pathname.match(/^\/forms(?:\/u\/\d+)?\/d\/e\/([\w-]+)/);
  if (pub) return `https://docs.google.com/forms/d/e/${pub[1]}/viewform`;
  const edit = url.pathname.match(/^\/forms(?:\/u\/\d+)?\/d\/([\w-]+)/);
  if (edit) return `https://docs.google.com/forms/d/${edit[1]}/viewform`;
  return null;
}

/** Pull the questions out of a public form page's HTML. Null when the page has no form data. */
export function parseGoogleForm(html: string): ImportedForm | null {
  const m = html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*([\s\S]*?);\s*<\/script>/);
  if (!m) return null;
  let data: any;
  try {
    data = JSON.parse(m[1]);
  } catch {
    return null;
  }
  const info = data?.[1];
  if (!Array.isArray(info) || !Array.isArray(info[1])) return null;

  const title = str(info[8]) || str(data[3]);
  const description = str(info[0]);
  const questions: ImportedQuestion[] = [];
  let skipped = 0;

  for (const item of info[1]) {
    if (!Array.isArray(item)) continue;
    const kind = item[3];
    if (kind === HEADER || kind === SECTION) continue; // Layout, not questions
    if (kind === IMAGE || kind === VIDEO) { skipped++; continue; }

    const label = str(item[1]) || str(item[2]);
    if (!label) continue;
    if (questions.length >= MAX_QUESTIONS) { skipped++; continue; }

    const entries: any[] = Array.isArray(item[4]) ? item[4] : [];
    const required = entries.some((e) => Array.isArray(e) && e[2] === 1);

    if (kind === SHORT) {
      questions.push({ label: clip(label, 200), type: LINKISH.test(label) ? 'url' : 'text', required });
    } else if (kind === PARAGRAPH) {
      questions.push({ label: clip(label, 200), type: 'longtext', required });
    } else if (kind === MULTIPLE_CHOICE || kind === CHECKBOXES || kind === DROPDOWN) {
      // Google marks its "Other" choice with a flag (and an empty label) instead of a normal option.
      const raw: any[] = Array.isArray(entries[0]?.[1]) ? entries[0][1] : [];
      const hasOther = raw.some((o) => Array.isArray(o) && o[4] === 1);
      const options = cleanOptions(raw.filter((o) => !(Array.isArray(o) && o[4] === 1)).map((o) => str(o?.[0])));
      const type: QuestionType = kind === CHECKBOXES ? 'checkboxes' : kind === DROPDOWN ? 'dropdown' : 'choice';
      if (options.length < MIN_OPTIONS) {
        // Too few real options to pick from: let developers type instead.
        questions.push({
          label: clip(options.length ? `${label} (${options[0]})` : label, 200),
          type: 'text',
          required,
          note: `Was a ${TYPE_NAMES[kind]} question with fewer than ${MIN_OPTIONS} options. Developers will type their answer.`,
        });
      } else {
        questions.push({
          label: clip(label, 200),
          type,
          required,
          options,
          ...(hasOther ? { note: 'The Google form had an "Other" option. Lineup has no free-text "Other", so it was left out.' } : {}),
        });
      }
    } else {
      // No Lineup match: keep it as short text and list the choices so developers know what to write.
      const choices = (Array.isArray(entries[0]?.[1]) ? entries[0][1] : [])
        .map((o: any) => str(o?.[0]))
        .filter(Boolean);
      const withChoices = choices.length ? `${label} (${choices.join(', ')})` : label;
      const name = TYPE_NAMES[kind] ?? 'unsupported';
      questions.push({
        label: clip(withChoices, 200),
        type: 'text',
        required,
        note: `Was a ${name} question in Google Forms. Developers will type their answer.`,
      });
    }
  }

  return { title: clip(title, 80), description: clip(description, 600), questions, skipped };
}

const ALLOWED_HOSTS = new Set(['docs.google.com', 'forms.gle']);

export class FormImportError extends Error {}

/** Server side only. Follows redirects by hand so we never fetch anything but Google Forms. */
export async function fetchGoogleForm(input: string): Promise<ImportedForm> {
  let url = normaliseFormUrl(input);
  if (!url) throw new FormImportError('That doesn\'t look like a Google Form link. Use the link from the form\'s Send button.');

  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, {
      redirect: 'manual',
      headers: { 'accept-language': 'en', 'user-agent': 'Mozilla/5.0 (compatible; LineupFormImport/1.0)' },
    });
    if (res.status >= 300 && res.status < 400) {
      const next = new URL(res.headers.get('location') ?? '', url);
      if (next.hostname === 'accounts.google.com') {
        throw new FormImportError('This form needs a Google sign-in to open. Set it to accept responses from anyone, or fill the form in by hand.');
      }
      if (!ALLOWED_HOSTS.has(next.hostname) || next.protocol !== 'https:') break;
      url = next.href;
      continue;
    }
    if (res.status === 404) throw new FormImportError('We couldn\'t find that form. Check the link and that the form is published.');
    if (!res.ok) break;

    const form = parseGoogleForm(await res.text());
    if (!form) throw new FormImportError('We couldn\'t read the questions from that form. It may be closed or private. You can still fill the form in by hand.');
    return form;
  }
  throw new FormImportError('We couldn\'t open that form. You can still fill the form in by hand.');
}
