/* Question types shared by the organiser's builder, the developer's form, the server and the
   Google Form import. No server imports here, so Vue components can use it too. */

export type QuestionType = 'text' | 'longtext' | 'url' | 'choice' | 'checkboxes' | 'dropdown';

export const QUESTION_TYPES: Record<QuestionType, string> = {
  text: 'Short text',
  longtext: 'Long text',
  url: 'URL',
  choice: 'Pick one',
  checkboxes: 'Checkboxes',
  dropdown: 'Dropdown',
};

/** Types where the developer picks from the organiser's options. */
export const CHOICE_TYPES: QuestionType[] = ['choice', 'checkboxes', 'dropdown'];
export const isQuestionType = (v: unknown): v is QuestionType => typeof v === 'string' && v in QUESTION_TYPES;
export const isChoiceType = (t: unknown): boolean => CHOICE_TYPES.includes(t as QuestionType);

/** Custom questions an organiser can ask, on top of the Steam app ID and contact email. */
export const MAX_QUESTIONS = 30;

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 20;
export const MAX_OPTION_LENGTH = 100;

/** Trimmed, non-empty, unique options, up to the limit. */
export function cleanOptions(input: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of Array.isArray(input) ? input : []) {
    const o = String(raw ?? '').trim().slice(0, MAX_OPTION_LENGTH);
    if (!o || seen.has(o.toLowerCase())) continue;
    seen.add(o.toLowerCase());
    out.push(o);
    if (out.length >= MAX_OPTIONS) break;
  }
  return out;
}

/** A stored answer: text for most types, a list for checkboxes. */
export type Answer = string | string[];

/** One line of text for showing an answer anywhere. */
export function answerText(a: unknown): string {
  if (Array.isArray(a)) return a.map((v) => String(v ?? '').trim()).filter(Boolean).join(', ');
  return typeof a === 'string' ? a.trim() : '';
}
