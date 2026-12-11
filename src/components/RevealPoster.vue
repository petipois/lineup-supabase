<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { createClient } from '@supabase/supabase-js';

type Sub = { id: string; game_name: string; developers: string | null; header_image: string | null; status: string };
const props = defineProps<{
  title: string; eventId: string; initial: Sub[]; isOwner: boolean; supabaseUrl: string; anonKey: string;
}>();

const all = ref<Sub[]>([...props.initial]);
// Every accepted game gets a slot: there is no fixed number.
const accepted = computed(() => all.value.filter((s) => s.status === 'accepted'));
// Visitors see the finished poster; the owner sees numbered slots until they trigger the reveal.
const revealed = ref(props.isOwner ? 0 : Infinity);
const running = ref(false);
let timer: ReturnType<typeof setInterval> | undefined;

function reveal() {
  if (running.value) return;
  clearInterval(timer);
  revealed.value = 0;
  running.value = true;
  const total = accepted.value.length;
  // About 0.7s per game, but a long lineup still finishes in roughly 15 seconds.
  const step = Math.max(150, Math.min(700, 15000 / Math.max(total, 1)));
  timer = setInterval(() => {
    revealed.value++;
    if (revealed.value >= accepted.value.length) {
      clearInterval(timer);
      running.value = false;
    }
  }, step);
}

const supabase = createClient(props.supabaseUrl, props.anonKey);
const channel = supabase.channel('reveal-' + props.eventId);
onMounted(() => {
  channel
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'lineup_submissions', filter: `event_id=eq.${props.eventId}` }, (p) => {
      const n = p.new as Sub;
      all.value = all.value.map((s) => (s.id === n.id ? { ...s, ...n } : s));
    })
    .subscribe();
});
onBeforeUnmount(() => {
  clearInterval(timer);
  supabase.removeChannel(channel);
});

const tile = (i: number) => accepted.value[i];
</script>

<template>
  <div class="poster">
    <header>
      <div class="kicker">THE LINEUP</div>
      <h1>{{ title }}</h1>
      <button v-if="isOwner && accepted.length" class="btn btn-primary btn-lg" :disabled="running" @click="reveal">
        {{ running ? 'Revealing…' : 'Reveal the lineup' }}
      </button>
    </header>

    <p v-if="!accepted.length" class="none muted">No games have been accepted for this event yet.</p>
    <div v-else class="grid">
      <template v-for="i in accepted.length" :key="accepted[i - 1].id">
        <div v-if="tile(i - 1) && i <= revealed" class="tile drop">
          <img v-if="tile(i - 1).header_image" :src="tile(i - 1).header_image!" :alt="tile(i - 1).game_name" />
          <div class="cap">
            <div class="name">{{ tile(i - 1).game_name }}</div>
            <div class="dev">{{ tile(i - 1).developers }}</div>
          </div>
        </div>
        <div v-else class="tile empty"><span>{{ String(i).padStart(2, '0') }}</span></div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.poster { display: flex; flex-direction: column; gap: 40px; }
header { display: flex; flex-direction: column; align-items: center; gap: 16px; text-align: center; padding-top: 24px; }
.none { text-align: center; margin: 0; }
.kicker { color: var(--amber); letter-spacing: .3em; font-weight: 600; font-size: 14px; }
h1 { font-size: 72px; line-height: 1; letter-spacing: -0.02em; text-transform: uppercase; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px; }
.tile { position: relative; aspect-ratio: 460/215; border-radius: 14px; overflow: hidden; border: 1px solid var(--line); background: var(--surface); }
.tile.empty { display: flex; align-items: center; justify-content: center; border-style: dashed; color: var(--line); font-family: 'Space Grotesk', sans-serif; font-size: 40px; font-weight: 700; }
.tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cap { position: absolute; inset: auto 0 0 0; padding: 28px 14px 12px; background: linear-gradient(transparent, rgba(0,0,0,.85)); }
.name { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 18px; }
.dev { font-size: 13px; color: var(--muted); }
.drop { animation: drop .55s cubic-bezier(.2,1.2,.3,1) both; }
@keyframes drop {
  from { opacity: 0; transform: translateY(-40px) scale(.92); }
  to { opacity: 1; transform: none; }
}
@media (prefers-reduced-motion: reduce) { .drop { animation: none; } }
@media (max-width: 640px) { h1 { font-size: 40px; } }
button:disabled { opacity: .6; }
</style>
