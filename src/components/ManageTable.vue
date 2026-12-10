<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { createClient } from '@supabase/supabase-js';

type Row = {
  id: string; game_name: string; developers: string | null; header_image: string | null;
  status: 'pending' | 'accepted' | 'rejected'; email: string; answer: string; steam_app_id: number;
};
const props = defineProps<{ slug: string; eventId: string; initial: Row[]; supabaseUrl: string; anonKey: string }>();

const rows = ref<Row[]>([...props.initial]);
const filter = ref<'all' | 'pending' | 'accepted' | 'rejected'>('all');
const busy = ref<string | null>(null);

const count = (s: string) => rows.value.filter((r) => r.status === s).length;
const shown = computed(() => (filter.value === 'all' ? rows.value : rows.value.filter((r) => r.status === filter.value)));

async function refetch() {
  const res = await fetch('/api/rows?slug=' + encodeURIComponent(props.slug));
  if (res.ok) rows.value = await res.json();
}

async function decide(r: Row, status: Row['status']) {
  busy.value = r.id;
  const prev = r.status;
  r.status = status;
  const res = await fetch('/api/status', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: r.id, status }),
  });
  if (!res.ok) r.status = prev;
  busy.value = null;
}

const supabase = createClient(props.supabaseUrl, props.anonKey);
const channel = supabase.channel('manage-' + props.eventId);
onMounted(() => {
  // New rows need the private email and answer, so refetch from the owner-only route.
  channel
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'lineup_submissions', filter: `event_id=eq.${props.eventId}` }, () => setTimeout(refetch, 600))
    .subscribe();
});
onBeforeUnmount(() => supabase.removeChannel(channel));

const tabs = ['all', 'pending', 'accepted', 'rejected'] as const;
</script>

<template>
  <div class="wrap-t">
    <div class="stats">
      <div class="card stat"><div class="n">{{ rows.length }}</div><div class="muted">Submissions</div></div>
      <div class="card stat"><div class="n">{{ count('pending') }}</div><div class="muted">Pending</div></div>
      <div class="card stat"><div class="n ok">{{ count('accepted') }}</div><div class="muted">Accepted</div></div>
      <div class="card stat"><div class="n bad">{{ count('rejected') }}</div><div class="muted">Rejected</div></div>
    </div>

    <div class="tabs">
      <button v-for="t in tabs" :key="t" class="tab" :class="{ on: filter === t }" @click="filter = t">
        {{ t.charAt(0).toUpperCase() + t.slice(1) }}
      </button>
    </div>

    <div class="scroll card">
      <table class="t">
        <thead>
          <tr><th>Game</th><th>Contact</th><th>Answer</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="r in shown" :key="r.id">
            <td>
              <div class="game">
                <img v-if="r.header_image" :src="r.header_image" alt="" />
                <div>
                  <a :href="`https://store.steampowered.com/app/${r.steam_app_id}`" target="_blank" rel="noopener" class="name">{{ r.game_name }}</a>
                  <div class="muted small">{{ r.developers }}</div>
                </div>
              </div>
            </td>
            <td class="small">{{ r.email }}</td>
            <td class="small ans">{{ r.answer }}</td>
            <td><span class="chip" :class="r.status">{{ r.status }}</span></td>
            <td class="acts">
              <button class="btn btn-sm btn-ok" :disabled="busy === r.id || r.status === 'accepted'" @click="decide(r, 'accepted')">Accept</button>
              <button class="btn btn-sm btn-bad" :disabled="busy === r.id || r.status === 'rejected'" @click="decide(r, 'rejected')">Reject</button>
            </td>
          </tr>
          <tr v-if="!shown.length"><td colspan="5" class="muted empty">Nothing here yet.</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.wrap-t { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 14px; }
.stat { padding: 16px; }
.n { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 34px; line-height: 1.1; }
.n.ok { color: var(--ok); } .n.bad { color: var(--bad); }
.tabs { display: flex; flex-wrap: wrap; gap: 8px; }
.tab { background: transparent; color: var(--muted); border: 1px solid var(--line); border-radius: 999px; padding: 6px 14px; font: inherit; cursor: pointer; }
.tab.on { color: var(--on-amber, #1A1206); background: var(--amber); border-color: var(--amber); }
.scroll { padding: 0; overflow-x: auto; }
.t { width: 100%; border-collapse: collapse; min-width: 720px; }
th { text-align: left; font-size: 12px; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); padding: 12px 14px; border-bottom: 1px solid var(--line); }
td { padding: 12px 14px; border-bottom: 1px solid var(--line); vertical-align: middle; }
tr:last-child td { border-bottom: none; }
.game { display: flex; align-items: center; gap: 12px; }
.game img { width: 92px; aspect-ratio: 460/215; object-fit: cover; border-radius: 6px; }
.name { font-weight: 600; color: var(--text); text-decoration: none; }
.small { font-size: 13px; }
.ans { max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.acts { display: flex; gap: 8px; }
.acts button:disabled { opacity: .4; cursor: default; }
.empty { text-align: center; padding: 32px; }
</style>
