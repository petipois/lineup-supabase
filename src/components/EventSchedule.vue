<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

const props = defineProps<{ slug: string; closesAt: string | null; closed: boolean }>();

// 'close' and 'reopen' ask for a second click before anything changes.
const mode = ref<'idle' | 'edit' | 'close'>('idle');
const when = ref('');
const busy = ref(false);
const error = ref('');

// datetime-local has no timezone: work in the organiser's own clock, send ISO to the server.
const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const minClose = ref('');
onMounted(() => (minClose.value = toLocalInput(new Date(Date.now() + 5 * 60_000))));

function startEdit() {
  error.value = '';
  // Start from the current closing time if it's still ahead, otherwise a week from now.
  const current = props.closesAt ? new Date(props.closesAt) : null;
  const start = current && current.getTime() > Date.now() ? current : new Date(Date.now() + 7 * 86400_000);
  when.value = toLocalInput(start);
  mode.value = 'edit';
}

const reopening = computed(() => props.closed);

async function send(body: Record<string, unknown>) {
  busy.value = true;
  error.value = '';
  const res = await fetch('/api/schedule', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: props.slug, ...body }),
  }).catch(() => null);
  const json = await res?.json().catch(() => null);
  if (res?.ok) {
    // The countdown, the event page and the reveal all read the new state on reload.
    location.reload();
    return;
  }
  error.value = json?.error ?? 'Something went wrong. Try again.';
  busy.value = false;
}

function save() {
  if (!when.value) return (error.value = 'Choose a closing date.');
  const d = new Date(when.value);
  if (isNaN(d.getTime()) || d.getTime() <= Date.now()) return (error.value = 'The closing date must be in the future.');
  send({ action: 'reschedule', closes_at: d.toISOString() });
}
</script>

<template>
  <div class="schedule">
    <div v-if="mode === 'idle'" class="row">
      <button class="btn btn-sm btn-ghost" type="button" @click="startEdit">
        {{ closed ? 'Reopen submissions' : 'Change end time' }}
      </button>
      <button v-if="!closed" class="btn btn-sm btn-bad" type="button" @click="mode = 'close'; error = ''">Close submissions now</button>
    </div>

    <div v-else-if="mode === 'close'" class="card panel" role="group" aria-labelledby="close-title">
      <strong id="close-title">Close submissions now?</strong>
      <p class="muted">Developers can't submit any more games, and your lineup reveal unlocks on the reveal page. You can reopen later by setting a new end time.</p>
      <div class="row">
        <button class="btn btn-sm btn-bad" type="button" :disabled="busy" @click="send({ action: 'close' })">{{ busy ? 'Closing…' : 'Yes, close now' }}</button>
        <button class="btn btn-sm btn-ghost" type="button" :disabled="busy" @click="mode = 'idle'">Cancel</button>
      </div>
    </div>

    <form v-else class="card panel" @submit.prevent="save">
      <label for="new-close"><strong>{{ reopening ? 'Reopen until' : 'Submissions close' }}</strong></label>
      <input id="new-close" v-model="when" type="datetime-local" :min="minClose" required />
      <p class="muted">
        <template v-if="reopening">Developers can submit again until this time. The lineup reveal is hidden again until submissions close.</template>
        <template v-else>Make it earlier or later. It has to be in the future; to stop now, use Close submissions now.</template>
      </p>
      <div class="row">
        <button class="btn btn-sm btn-primary" type="submit" :disabled="busy">{{ busy ? 'Saving…' : reopening ? 'Reopen' : 'Save end time' }}</button>
        <button class="btn btn-sm btn-ghost" type="button" :disabled="busy" @click="mode = 'idle'">Cancel</button>
      </div>
    </form>

    <p v-if="error" class="err" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.schedule { display: flex; flex-direction: column; gap: 8px; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.panel { display: flex; flex-direction: column; gap: 10px; max-width: 520px; padding: 16px 18px; }
.panel p { margin: 0; font-size: 14px; }
.panel input { max-width: 280px; }
.err { margin: 0; color: var(--bad); font-size: 14px; }
button:disabled { opacity: 0.5; cursor: default; }
</style>
