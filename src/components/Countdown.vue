<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps<{ closesAt: string; label?: string }>();

const target = new Date(props.closesAt).getTime();
// The server renders a snapshot; the browser's clock and timezone take over on hydration.
const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | undefined;

const left = computed(() => Math.max(0, target - now.value));
const done = computed(() => left.value === 0);
const parts = computed(() => {
  const s = Math.floor(left.value / 1000);
  return [
    { n: Math.floor(s / 86400), unit: 'days' },
    { n: Math.floor((s % 86400) / 3600), unit: 'hours' },
    { n: Math.floor((s % 3600) / 60), unit: 'mins' },
    { n: s % 60, unit: 'secs' },
  ];
});
const closesText = new Date(props.closesAt).toLocaleString(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const pad = (n: number) => String(n).padStart(2, '0');

onMounted(() => {
  now.value = Date.now();
  if (done.value) return; // Already closed on arrival: nothing to count, and no reload loop.
  timer = setInterval(() => {
    now.value = Date.now();
    if (done.value && timer) {
      clearInterval(timer);
      // Reload once so the page swaps the form for the closed state.
      setTimeout(() => location.reload(), 1500);
    }
  }, 1000);
});
onBeforeUnmount(() => timer && clearInterval(timer));
</script>

<template>
  <div class="countdown card" role="timer" data-allow-mismatch="attribute" :aria-label="done ? 'Submissions closed' : `Submissions close ${closesText}`">
    <div class="label muted">{{ done ? 'Submissions closed' : (label ?? 'Submissions close in') }}</div>
    <div v-if="!done" class="units" data-allow-mismatch="children">
      <div v-for="p in parts" :key="p.unit" class="unit">
        <span class="n" data-allow-mismatch="text">{{ pad(p.n) }}</span>
        <span class="u muted">{{ p.unit }}</span>
      </div>
    </div>
    <div class="when muted" data-allow-mismatch="text">{{ closesText }}</div>
  </div>
</template>

<style scoped>
.countdown { display: inline-flex; flex-direction: column; gap: 10px; padding: 16px 20px; align-self: flex-start; }
.label { font-size: 13px; font-weight: 500; letter-spacing: 0.04em; text-transform: uppercase; }
.units { display: flex; gap: 18px; }
.unit { display: flex; flex-direction: column; align-items: center; min-width: 44px; }
.n { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 34px; line-height: 1; color: var(--amber); font-variant-numeric: tabular-nums; }
.u { font-size: 12px; margin-top: 4px; }
.when { font-size: 13px; }
@media (max-width: 640px) { .units { gap: 12px; } .n { font-size: 26px; } }
</style>
