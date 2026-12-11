<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

// Public event page: shows how many games are in, never which ones.
// Polls a count-only route, so no game names ever reach the browser.
const props = defineProps<{ slug: string; initial: number; max: number | null; live: boolean }>();

const count = ref(props.initial);
let timer: ReturnType<typeof setInterval> | undefined;

async function refresh() {
  if (document.hidden) return;
  const res = await fetch('/api/count?slug=' + encodeURIComponent(props.slug)).catch(() => null);
  const json = res?.ok ? await res.json().catch(() => null) : null;
  if (typeof json?.count === 'number') count.value = json.count;
}

onMounted(() => {
  if (props.live) timer = setInterval(refresh, 15000);
});
onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
  <section class="card counter" aria-live="polite">
    <div class="n">{{ count }}</div>
    <div class="label">{{ count === 1 ? 'game submitted' : 'games submitted' }}</div>
    <div v-if="max" class="bar" role="progressbar" :aria-valuenow="count" aria-valuemin="0" :aria-valuemax="max">
      <span :style="{ width: Math.min(100, (count / max) * 100) + '%' }"></span>
    </div>
    <p class="muted small">
      <template v-if="max">{{ Math.max(0, max - count) }} of {{ max }} spots left. </template>
      <template v-if="live"><span class="dot amber"></span>Updating live</template>
    </p>
  </section>
</template>

<style scoped>
.counter { display: flex; flex-direction: column; gap: 6px; }
.n { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 64px; line-height: 1; color: var(--amber); }
.label { font-size: 18px; font-weight: 500; }
.bar { height: 8px; border-radius: 999px; background: var(--chip); overflow: hidden; margin-top: 10px; }
.bar span { display: block; height: 100%; background: var(--amber); border-radius: inherit; transition: width 0.4s ease; }
.small { font-size: 13px; margin-top: 6px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.dot.amber { background: var(--amber); }
</style>
