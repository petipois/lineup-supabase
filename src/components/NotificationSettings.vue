<script setup lang="ts">
import { computed, ref } from 'vue';

const props = defineProps<{ slug: string; every: number; email: string; signInEmail: string }>();

const every = ref(props.every);
const email = ref(props.email);
const saving = ref(false);
const testing = ref(false);
const note = ref<{ ok: boolean; text: string } | null>(null);

const sendsTo = computed(() => email.value.trim() || props.signInEmail || 'your sign-in email');
const presets = [1, 5, 10, 25, 50];

async function post(body: Record<string, unknown>) {
  const res = await fetch('/api/notifications', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: props.slug, ...body }),
  }).catch(() => null);
  const json = await res?.json().catch(() => null);
  return { ok: !!res?.ok, json };
}

async function save() {
  saving.value = true;
  note.value = null;
  const { ok, json } = await post({ action: 'save', every: Number(every.value), email: email.value });
  note.value = ok ? { ok: true, text: 'Saved.' } : { ok: false, text: json?.error ?? 'Could not save.' };
  saving.value = false;
}

async function test() {
  testing.value = true;
  note.value = null;
  const { ok, json } = await post({ action: 'test', to: email.value.trim() || undefined });
  note.value = ok
    ? { ok: true, text: `Sent ${json.sent} test emails to ${json.to}. They can take a minute to arrive.` }
    : { ok: false, text: json?.error ?? 'Could not send the test emails.' };
  testing.value = false;
}
</script>

<template>
  <section class="card notif" aria-labelledby="notif-title">
    <div class="intro">
      <h2 id="notif-title">Notifications</h2>
      <p class="muted">
        Developers get an email when they submit, and again when you approve or reject their game.
        You get an update with the number of pending games as submissions come in.
      </p>
    </div>

    <form class="grid" @submit.prevent="save">
      <div class="field">
        <label for="notif-every">Email me after every</label>
        <div class="every">
          <input id="notif-every" v-model.number="every" type="number" min="0" max="1000" step="1" inputmode="numeric" />
          <span class="muted">submissions</span>
        </div>
        <div class="presets">
          <button v-for="n in presets" :key="n" type="button" class="chip" :class="{ on: every === n }" @click="every = n">{{ n }}</button>
          <button type="button" class="chip" :class="{ on: every === 0 }" @click="every = 0">Off</button>
        </div>
      </div>

      <div class="field">
        <label for="notif-email">Send my updates to</label>
        <input id="notif-email" v-model="email" type="email" :placeholder="signInEmail || 'you@example.com'" autocomplete="email" />
        <span class="hint">Leave empty to use your sign-in email{{ signInEmail ? ` (${signInEmail})` : '' }}.</span>
      </div>

      <div class="actions">
        <button class="btn btn-primary btn-sm" type="submit" :disabled="saving">{{ saving ? 'Saving…' : 'Save' }}</button>
        <button class="btn btn-ghost btn-sm" type="button" :disabled="testing" @click="test">
          {{ testing ? 'Sending…' : 'Send me test emails' }}
        </button>
        <span class="muted small">Tests go to {{ sendsTo }}.</span>
      </div>
      <p v-if="note" class="note" :class="{ bad: !note.ok }" role="status">{{ note.text }}</p>
    </form>
  </section>
</template>

<style scoped>
.notif { display: flex; flex-direction: column; gap: 20px; margin-top: 28px; }
.intro { display: flex; flex-direction: column; gap: 6px; }
h2 { font-size: 22px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px 28px; align-items: start; }
.every { display: flex; align-items: center; gap: 10px; }
.every input { width: 110px; }
.presets { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { border: 1px solid var(--line); cursor: pointer; font: inherit; font-size: 13px; }
.chip.on { background: var(--amber); color: var(--on-amber); border-color: var(--amber); }
.actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.small { font-size: 13px; }
.note { grid-column: 1 / -1; margin: 0; color: var(--ok); font-size: 14px; }
.note.bad { color: var(--bad); }
button:disabled { opacity: 0.5; cursor: default; }
</style>
