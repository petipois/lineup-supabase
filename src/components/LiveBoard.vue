<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { createClient } from '@supabase/supabase-js';

type Sub = { id: string; game_name: string; developers: string | null; header_image: string | null; status: string };
const props = defineProps<{ eventId: string; initial: Sub[]; supabaseUrl: string; anonKey: string }>();

const subs = ref<Sub[]>([...props.initial]);
const supabase = createClient(props.supabaseUrl, props.anonKey);
const channel = supabase.channel('board-' + props.eventId);

onMounted(() => {
  channel
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'lineup_submissions', filter: `event_id=eq.${props.eventId}` }, (p) => {
      subs.value = [p.new as Sub, ...subs.value];
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'lineup_submissions', filter: `event_id=eq.${props.eventId}` }, (p) => {
      subs.value = subs.value.map((s) => (s.id === (p.new as Sub).id ? { ...s, ...(p.new as Sub) } : s));
    })
    .subscribe();
});
onBeforeUnmount(() => supabase.removeChannel(channel));

const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
</script>

<template>
  <section class="board">
    <div class="head">
      <h2>Live board</h2>
      <div class="muted count"><span class="dot amber"></span>{{ subs.length }} submissions · updating live</div>
    </div>
    <p v-if="!subs.length" class="muted">No submissions yet. The first one will appear here instantly.</p>
    <div class="list">
      <div v-for="s in subs" :key="s.id" class="item card">
        <div class="capsule thumb"><img v-if="s.header_image" :src="s.header_image" :alt="s.game_name" /></div>
        <div class="info">
          <div class="name">{{ s.game_name }}</div>
          <div class="muted small">{{ s.developers }}</div>
        </div>
        <span class="chip" :class="s.status">{{ label(s.status) }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.board { display: flex; flex-direction: column; gap: 16px; }
.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
h2 { font-size: 24px; }
.count { display: flex; align-items: center; gap: 8px; font-size: 14px; }
.dot.amber { background: var(--amber); }
.list { display: flex; flex-direction: column; gap: 12px; }
.item { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding: 14px; border-radius: 14px; }
.thumb { flex: none; width: 112px; }
.info { flex: 1 1 160px; min-width: 0; }
.name { font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 17px; }
.small { font-size: 13px; }
</style>
