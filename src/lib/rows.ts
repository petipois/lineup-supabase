import { admin } from './supabase';

/** Organiser-only rows: submissions plus the private contact email and first answer. */
export async function getRows(eventId: string) {
  const { data: subs } = await admin
    .from('submissions')
    .select('*')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });
  const list = subs ?? [];
  const ids = list.map((s) => s.id);
  const { data: ans } = ids.length
    ? await admin.from('answers').select('submission_id, field_id, value').in('submission_id', ids)
    : { data: [] as { submission_id: string; field_id: string | null; value: string }[] };

  return list.map((s) => {
    const mine = (ans ?? []).filter((a) => a.submission_id === s.id);
    return {
      ...s,
      email: mine.find((a) => !a.field_id)?.value ?? '',
      answer: mine.find((a) => a.field_id)?.value ?? '',
    };
  });
}

export async function getOwnedEvent(slug: string, userId: string | undefined) {
  if (!userId) return null;
  const { data } = await admin.from('events').select('*').eq('slug', slug).eq('owner_id', userId).maybeSingle();
  return data;
}
