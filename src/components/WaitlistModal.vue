<script setup lang="ts">
import { nextTick, onMounted, reactive, ref } from 'vue';

type Entry = { email: string; events_per_year: string | null; price_per_event: string | null; billing: string | null; notes: string | null };

const props = defineProps<{
  /** Prefilled from the organiser's Clerk account. */
  email?: string | null;
  /** Their earlier answers, if they've already joined. */
  entry?: Entry | null;
  /** Open as soon as the page loads (on /new when they already have an event). */
  autoOpen?: boolean;
  label?: string;
  buttonClass?: string;
}>();

const eventsPerYear = [
  { value: '2', text: '2' },
  { value: '3-5', text: '3 to 5' },
  { value: '6-10', text: '6 to 10' },
  { value: '10+', text: 'More than 10' },
];
const prices = [
  { value: '0', text: "I'd only use it if free" },
  { value: '1-10', text: '£1 to £10' },
  { value: '10-20', text: '£10 to £20' },
  { value: '20-30', text: '£20 to £30' },
  { value: '30+', text: 'More than £30' },
];
const billing = [
  { value: 'per_event', text: 'Pay per event' },
  { value: 'yearly', text: 'Yearly plan, unlimited events' },
  { value: 'either', text: 'Either is fine' },
];

const form = reactive({
  email: props.entry?.email ?? props.email ?? '',
  events_per_year: props.entry?.events_per_year ?? '',
  price_per_event: props.entry?.price_per_event ?? '',
  billing: props.entry?.billing ?? '',
  notes: props.entry?.notes ?? '',
});
const joined = ref(!!props.entry);
const done = ref(false);
const saving = ref(false);
const error = ref('');
const dialog = ref<HTMLDialogElement | null>(null);

function open() {
  done.value = false;
  error.value = '';
  nextTick(() => dialog.value?.showModal());
}
const close = () => dialog.value?.close();
const onBackdrop = (e: MouseEvent) => e.target === dialog.value && close();
onMounted(() => props.autoOpen && open());

async function submit() {
  error.value = '';
  saving.value = true;
  try {
    const res = await fetch('/api/waitlist', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(form),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? 'Something went wrong.');
    joined.value = true;
    done.value = true;
  } catch (e: any) {
    error.value = e.message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <button type="button" :class="buttonClass ?? 'btn btn-primary'" @click="open">{{ label ?? 'New event' }}</button>

  <dialog ref="dialog" class="modal" aria-labelledby="wl-title" @click="onBackdrop">
    <div class="sheet">
      <button class="x" type="button" aria-label="Close" @click="close">✕</button>

      <template v-if="done">
        <div class="thanks">
          <div class="tick" aria-hidden="true">✓</div>
          <h2 id="wl-title">You're on the list</h2>
          <p class="muted">Thanks! We'll email <b>{{ form.email }}</b> when you can run more than one event.</p>
          <button class="btn btn-primary" type="button" @click="close">Done</button>
        </div>
      </template>

      <form v-else class="form" @submit.prevent="submit">
        <div class="pill soon">Feature wishlist</div>
        <h2 id="wl-title">Multiple events are coming</h2>
        <p class="muted intro">
          For now each organiser can run one event. Tell us what you'd need and we'll let you know when more events are ready.
          <template v-if="joined"> You're already on the list; you can update your answers.</template>
        </p>

        <div class="field">
          <label for="wl-email">Email <span class="req">*</span></label>
          <input id="wl-email" v-model="form.email" type="email" autocomplete="email" required placeholder="you@festival.com" />
        </div>

        <fieldset class="field">
          <legend>How many events do you run a year? <span class="req">*</span></legend>
          <div class="choices">
            <label v-for="o in eventsPerYear" :key="o.value" class="choice" :class="{ on: form.events_per_year === o.value }">
              <input v-model="form.events_per_year" type="radio" name="wl-events" :value="o.value" required />
              {{ o.text }}
            </label>
          </div>
        </fieldset>

        <fieldset class="field">
          <legend>How much would you pay for each extra event? <span class="req">*</span></legend>
          <div class="choices">
            <label v-for="o in prices" :key="o.value" class="choice" :class="{ on: form.price_per_event === o.value }">
              <input v-model="form.price_per_event" type="radio" name="wl-price" :value="o.value" required />
              {{ o.text }}
            </label>
          </div>
        </fieldset>

        <fieldset class="field">
          <legend>How would you rather pay? <span class="req">*</span></legend>
          <div class="choices">
            <label v-for="o in billing" :key="o.value" class="choice" :class="{ on: form.billing === o.value }">
              <input v-model="form.billing" type="radio" name="wl-billing" :value="o.value" required />
              {{ o.text }}
            </label>
          </div>
        </fieldset>

        <div class="field">
          <label for="wl-notes">Anything else you'd want? <span class="muted">(optional)</span></label>
          <textarea id="wl-notes" v-model="form.notes" rows="3" maxlength="2000" placeholder="E.g. team members, emailing developers their result, a CSV export…"></textarea>
        </div>

        <p v-if="error" class="err">{{ error }}</p>
        <div class="actions">
          <button class="btn btn-ghost" type="button" @click="close">Not now</button>
          <button class="btn btn-primary" type="submit" :disabled="saving">{{ saving ? 'Saving…' : joined ? 'Update my answers' : 'Join the waitlist' }}</button>
        </div>
      </form>
    </div>
  </dialog>
</template>

<style scoped>
.modal { width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 48px); padding: 0; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); color: var(--text); }
.modal::backdrop { background: rgba(5, 6, 9, 0.72); backdrop-filter: blur(3px); }
.modal[open] { animation: pop 0.18s ease-out; }
@keyframes pop { from { opacity: 0; transform: translateY(8px) scale(0.98); } }
.sheet { position: relative; padding: 26px 26px 22px; }
.x { position: absolute; top: 14px; right: 14px; width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--line); background: transparent; color: var(--muted); cursor: pointer; }
.form { display: flex; flex-direction: column; gap: 18px; text-align: left; }
.soon { align-self: flex-start; color: var(--amber); font-size: 13px; }
h2 { font-size: 24px; margin: 0; }
.intro { margin: -6px 0 0; font-size: 15px; line-height: 1.5; }
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
legend { padding: 0; margin-bottom: 8px; font-weight: 500; }
.choices { display: flex; flex-wrap: wrap; gap: 8px; }
.choice { position: relative; display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--line); border-radius: 999px; padding: 7px 14px; font-size: 14px; cursor: pointer; user-select: none; }
.choice input { position: absolute; opacity: 0; pointer-events: none; }
.choice.on { border-color: var(--amber); background: rgba(255, 181, 74, 0.12); color: var(--amber); }
.choice:focus-within { outline: 2px solid var(--amber); outline-offset: 1px; }
.err { background: #3a1818; color: #ff8f8f; border-radius: 10px; padding: 10px 12px; margin: 0; font-size: 14px; }
.actions { display: flex; justify-content: flex-end; gap: 10px; }
.thanks { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; padding: 18px 4px 6px; }
.tick { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: var(--ok-bg); color: var(--ok); font-size: 26px; }
.thanks p { margin: 0 0 6px; }
button:disabled { opacity: 0.6; cursor: not-allowed; }
@media (max-width: 480px) { .actions .btn { flex: 1; } }
</style>
