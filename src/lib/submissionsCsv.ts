/* Organiser CSV export and import of an event's submissions. Server only.
   Every function here takes an event the caller has already checked the user owns. */

import { admin, getFields, type Field } from './supabase';
import { answerText, type Answer } from './questions';
import { fetchSteam, parseAppId } from './steam';
import { parseCsv, toCsv, unguard } from './csv';
import { FREE_MAX_SUBMISSIONS } from './plans';

type Status = 'pending' | 'accepted' | 'rejected';
const STATUSES: Status[] = ['pending', 'accepted', 'rejected'];

type Event = { id: string; slug: string; title: string; questions: never[] | null };
type Sub = {
  id: string;
  status: Status;
  steam_app_id: number;
  game_name: string;
  developers: string | null;
  release_date: string | null;
  dev_email: string;
  answers: Record<string, Answer> | null;
  created_at: string;
};

/** Fixed columns, in export order. `aliases` are other headings an imported file may use. */
const COLUMNS = {
  id: { heading: 'Submission ID', aliases: ['id', 'submission id'] },
  status: { heading: 'Status', aliases: ['status', 'decision'] },
  appId: { heading: 'Steam app ID', aliases: ['steam app id', 'app id', 'appid', 'steam_app_id', 'steam id'] },
  game: { heading: 'Game', aliases: [] },
  developers: { heading: 'Developer', aliases: [] },
  release: { heading: 'Release date', aliases: [] },
  email: { heading: 'Contact email', aliases: ['contact email', 'email', 'dev email', 'dev_email', 'developer email'] },
  submitted: { heading: 'Submitted', aliases: [] },
} as const;

/** Checkbox answers sit in one cell, separated by this. */
const LIST_SEP = '; ';

export const IMPORT_MAX_BYTES = 1024 * 1024;
export const IMPORT_MAX_ROWS = 1000;
/** Each new game is looked up on Steam, so keep one import inside the function time limit. */
export const IMPORT_MAX_NEW = 50;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A heading per question. Repeated labels get a number so every column is unique. */
function questionHeadings(fields: Field[]) {
  const seen = new Map<string, number>();
  return fields.map((f) => {
    const base = f.label.trim() || 'Question';
    const n = (seen.get(norm(base)) ?? 0) + 1;
    seen.set(norm(base), n);
    return n > 1 ? `${base} (${n})` : base;
  });
}

async function allSubs(eventId: string) {
  const { data } = await admin
    .from('lineup_submissions')
    .select('id, status, steam_app_id, game_name, developers, release_date, dev_email, answers, created_at')
    .eq('event_id', eventId)
    .order('created_at', { ascending: true });
  return (data ?? []) as Sub[];
}

/* ───────────── export ───────────── */

export async function exportCsv(event: Event) {
  const fields = getFields(event);
  const subs = await allSubs(event.id);
  const header = [...Object.values(COLUMNS).map((c) => c.heading), ...questionHeadings(fields)];
  const rows = subs.map((s) => [
    s.id,
    s.status,
    s.steam_app_id,
    s.game_name,
    s.developers ?? '',
    s.release_date ?? '',
    s.dev_email,
    s.created_at,
    ...fields.map((f) => {
      const a = (s.answers ?? {})[f.id];
      return Array.isArray(a) ? a.join(LIST_SEP) : answerText(a);
    }),
  ]);
  return toCsv([header, ...rows]);
}

/* ───────────── import ───────────── */

export type ImportChange = { line: number; game: string; action: 'add' | 'update'; details: string[] };
export type ImportReport = {
  changes: ImportChange[];
  unchanged: number;
  errors: { line: number; message: string }[];
  /** Headings that matched nothing and were left out. */
  ignored: string[];
  applied: boolean;
};

type Planned =
  | { kind: 'update'; line: number; sub: Sub; patch: Partial<Pick<Sub, 'status' | 'dev_email' | 'answers'>>; details: string[] }
  | { kind: 'add'; line: number; appId: number; status: Status; email: string; answers: Record<string, Answer>; details: string[] };

/** Reads one answer cell for a question. Returns an error message for a choice that isn't an option. */
function readAnswer(f: Field, raw: string): { value: Answer | null } | { error: string } {
  const v = raw.trim();
  if (!v) return { value: null };
  if (f.kind === 'checkboxes' || f.kind === 'choice' || f.kind === 'dropdown') {
    const byLower = new Map(f.options.map((o) => [o.toLowerCase(), o]));
    if (f.kind !== 'checkboxes') {
      const o = byLower.get(v.toLowerCase());
      return o ? { value: o } : { error: `"${v}" is not an option for "${f.label}".` };
    }
    // Try semicolons first (what export writes), then commas.
    for (const sep of [';', ',']) {
      const parts = v.split(sep).map((p) => p.trim()).filter(Boolean);
      const picked = parts.map((p) => byLower.get(p.toLowerCase()));
      if (picked.every(Boolean)) return { value: f.options.filter((o) => picked.includes(o)) };
    }
    return { error: `"${v}" doesn't match the options for "${f.label}".` };
  }
  return { value: v.slice(0, 2000) };
}

const sameAnswer = (a: Answer | undefined, b: Answer | null) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Checks a CSV against the event and, unless dryRun, saves it. Rows with problems are skipped
    and reported; the rest still go through. */
export async function importCsv(event: Event, text: string, dryRun: boolean): Promise<ImportReport> {
  const report: ImportReport = { changes: [], unchanged: 0, errors: [], ignored: [], applied: false };
  const fail = (message: string) => ({ ...report, errors: [{ line: 0, message }] });

  const table = parseCsv(text);
  if (table.length < 2) return fail('The file has no rows under the header.');
  if (table.length - 1 > IMPORT_MAX_ROWS) return fail(`Import up to ${IMPORT_MAX_ROWS} rows at a time.`);

  // Match headings to columns and questions.
  const fields = getFields(event);
  const qHeads = questionHeadings(fields);
  const fixed: Partial<Record<keyof typeof COLUMNS, number>> = {};
  const qCols = new Map<number, Field>();
  table[0].forEach((h, i) => {
    const n = norm(unguard(h));
    if (!n) return;
    const key = (Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).find(
      (k) => norm(COLUMNS[k].heading) === n || (COLUMNS[k].aliases as readonly string[]).includes(n),
    );
    if (key && fixed[key] === undefined) return void (fixed[key] = i);
    const qi = qHeads.findIndex((q, j) => norm(q) === n || fields[j].id === h.trim());
    if (qi >= 0 && ![...qCols.values()].includes(fields[qi])) return void qCols.set(i, fields[qi]);
    report.ignored.push(h.trim());
  });
  if (fixed.id === undefined && fixed.appId === undefined)
    return fail('Add a "Steam app ID" column (or keep the "Submission ID" column from an export) so rows can be matched.');

  const subs = await allSubs(event.id);
  const byId = new Map(subs.map((s) => [s.id, s]));
  const byApp = new Map(subs.map((s) => [s.steam_app_id, s]));
  const seen = new Set<string>();
  const plans: Planned[] = [];

  table.slice(1).forEach((cells, r) => {
    const line = r + 2; // Line 1 is the header.
    const get = (i: number | undefined) => (i === undefined ? '' : unguard((cells[i] ?? '').trim()));
    const err = (message: string) => report.errors.push({ line, message });

    const idCell = get(fixed.id);
    const appCell = get(fixed.appId);
    const appId = appCell ? parseAppId(appCell) : null;
    if (appCell && !appId) return err(`"${appCell}" is not a Steam app ID (numbers only).`);

    let sub = idCell ? byId.get(idCell) : undefined;
    if (idCell && !sub && !appId) return err('This submission ID is not in this event.');
    sub ??= appId ? byApp.get(appId) : undefined;
    if (!sub && !appId) return err('Missing a Steam app ID.');

    const key = sub ? sub.id : `app:${appId}`;
    if (seen.has(key)) return err('This game appears more than once in the file.');
    seen.add(key);

    const statusCell = get(fixed.status).toLowerCase();
    const status = STATUSES.find((s) => s === statusCell);
    if (statusCell && !status) return err(`Status must be pending, accepted or rejected, not "${statusCell}".`);

    const email = get(fixed.email);
    if (email && !EMAIL.test(email)) return err(`"${email}" is not a valid email.`);

    const answers: Record<string, Answer | null> = {};
    for (const [i, f] of qCols) {
      const a = readAnswer(f, get(i));
      if ('error' in a) return err(a.error);
      answers[f.id] = a.value;
    }

    if (sub) {
      const details: string[] = [];
      const patch: Extract<Planned, { kind: 'update' }>['patch'] = {};
      if (status && status !== sub.status) {
        patch.status = status;
        details.push(`Status: ${sub.status} → ${status}`);
      }
      if (email && email !== sub.dev_email) {
        patch.dev_email = email;
        details.push(`Contact email: ${email}`);
      }
      const merged: Record<string, Answer> = { ...(sub.answers ?? {}) };
      for (const [id, v] of Object.entries(answers)) {
        if (sameAnswer(merged[id], v)) continue;
        if (v === null) delete merged[id];
        else merged[id] = v;
        const f = fields.find((x) => x.id === id)!;
        details.push(v === null ? `Cleared "${f.label}"` : `"${f.label}": ${answerText(v)}`);
      }
      if (details.some((d) => d.startsWith('"') || d.startsWith('Cleared'))) patch.answers = merged;
      if (!details.length) report.unchanged++;
      else plans.push({ kind: 'update', line, sub, patch, details });
      return;
    }

    if (!email) return err('New games need a contact email.');
    const clean = Object.fromEntries(Object.entries(answers).filter(([, v]) => v !== null)) as Record<string, Answer>;
    plans.push({ kind: 'add', line, appId: appId!, status: status ?? 'pending', email, answers: clean, details: [`New game, app ${appId}, ${status ?? 'pending'}`] });
  });

  const adds = plans.filter((p) => p.kind === 'add');
  if (adds.length > IMPORT_MAX_NEW) return fail(`The file adds ${adds.length} new games. Add up to ${IMPORT_MAX_NEW} per import.`);
  if (subs.length + adds.length > FREE_MAX_SUBMISSIONS)
    return fail(`Free events take up to ${FREE_MAX_SUBMISSIONS} games. This event has ${subs.length}, so add up to ${Math.max(0, FREE_MAX_SUBMISSIONS - subs.length)} more.`);

  const describe = (p: Planned, game: string): ImportChange => ({ line: p.line, game, action: p.kind, details: p.details });

  if (dryRun) {
    report.changes = plans.map((p) => describe(p, p.kind === 'update' ? p.sub.game_name : `Steam app ${p.appId}`));
    return report;
  }

  // Save, a few at a time so a big file stays inside the request time limit.
  const results: (ImportChange | null)[] = [];
  const run = async (p: Planned): Promise<ImportChange | null> => {
    if (p.kind === 'update') {
      const { error } = await admin.from('lineup_submissions').update(p.patch).eq('id', p.sub.id).eq('event_id', event.id);
      if (error) {
        report.errors.push({ line: p.line, message: 'Could not save this row.' });
        return null;
      }
      return describe(p, p.sub.game_name);
    }
    const game = await fetchSteam(p.appId).catch(() => null);
    if (!game) {
      report.errors.push({ line: p.line, message: `We could not find app ${p.appId} on Steam.` });
      return null;
    }
    const { details: _details, ...gameColumns } = game;
    const { error } = await admin
      .from('lineup_submissions')
      .insert({ event_id: event.id, ...gameColumns, dev_email: p.email, answers: p.answers, status: p.status });
    if (error) {
      const message =
        error.code === '23505' ? 'This game is already in the event.'
        : error.code === 'P0001' ? `Not added: ${error.message}` // Raised by the event's submission rules (closed, full).
        : 'Could not save this row.';
      report.errors.push({ line: p.line, message });
      return null;
    }
    return describe(p, game.game_name);
  };
  for (let i = 0; i < plans.length; i += 8) results.push(...(await Promise.all(plans.slice(i, i + 8).map(run))));

  report.changes = results.filter((c): c is ImportChange => !!c);
  report.errors.sort((a, b) => a.line - b.line);
  report.applied = true;
  return report;
}
