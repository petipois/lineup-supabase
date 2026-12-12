<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue';
import Steps from './Steps.vue';
import { FREE_MAX_SUBMISSIONS } from '../lib/plans';
import { STEAM_FIELDS, guessSteamField, type SteamField } from '../lib/steam';
import type { ImportedForm } from '../lib/googleForm';
import { QUESTION_TYPES, MAX_OPTIONS, MAX_OPTION_LENGTH, MAX_QUESTIONS, isChoiceType, type QuestionType } from '../lib/questions';

/** Prefill from a Google Form import. Without it the form starts empty. */
const props = defineProps<{ initial?: ImportedForm | null }>();

/* Three steps, matching what developers see on the submission form:
   1. Event details. 2. About the game: what Steam fills in. 3. Your questions: contact email
   (always asked) plus the organiser's own questions. */
const STEPS = ['Event details', 'About the game', 'Your questions'];
const step = ref(0);
const formEl = ref<HTMLFormElement | null>(null);

type Q = {
  key: number;
  label: string;
  type: QuestionType;
  required: boolean;
  /** Choices for pick one, checkboxes and dropdown questions. */
  options: string[];
  /** Set for questions on the "About the game" step; empty for the organiser's own questions. */
  steam: SteamField | '';
  /** Import warning, e.g. a multiple choice question that became short text. */
  note?: string;
};
let nextKey = 0;
const steamOptions = Object.entries(STEAM_FIELDS) as [SteamField, string][];
const urlFields: SteamField[] = ['website', 'store_url', 'trailer', 'screenshot'];
const longFields: SteamField[] = ['about'];
const typeFor = (f: SteamField): QuestionType => (urlFields.includes(f) ? 'url' : longFields.includes(f) ? 'longtext' : 'text');
const typeOptions = Object.entries(QUESTION_TYPES) as [QuestionType, string][];

// Imported questions that Steam can answer go on the "About the game" step. A long text
// question stays long.
function fromImport(q: ImportedForm['questions'][number]): Q {
  const guess = isChoiceType(q.type) ? null : guessSteamField(q.label);
  return {
    key: nextKey++,
    label: q.label,
    type: guess && q.type !== 'longtext' ? typeFor(guess) : q.type,
    required: q.required,
    steam: guess ?? '',
    options: [...(q.options ?? [])],
    note: q.note,
  };
}

const form = reactive({
  title: props.initial?.title ?? '',
  description: props.initial?.description ?? '',
  opens_at: '',
  closes_at: '',
  max_submissions: '' as string | number,
  allow_released: true,
});
const questions = ref<Q[]>(props.initial ? props.initial.questions.map(fromImport) : []);
const steamQs = computed(() => questions.value.filter((q) => q.steam));
const ownQs = computed(() => questions.value.filter((q) => !q.steam));
const full = computed(() => questions.value.length >= MAX_QUESTIONS);
// Steam details not asked for yet, offered as one-click additions.
const unusedSteam = computed(() => steamOptions.filter(([key]) => !questions.value.some((q) => q.steam === key)));
const error = ref('');
const loading = ref(false);

function addSteam(field: SteamField) {
  if (full.value) return;
  questions.value.push({ key: nextKey++, label: STEAM_FIELDS[field], type: typeFor(field), required: true, steam: field, options: [] });
}
function changeSteam(q: Q, field: SteamField) {
  q.steam = field;
  if (q.type !== 'longtext') q.type = typeFor(field);
}
function addOwn() {
  if (full.value) return;
  questions.value.push({ key: nextKey++, label: '', type: 'text', required: true, steam: '', options: [] });
}
const remove = (q: Q) => questions.value.splice(questions.value.indexOf(q), 1);
// An own question that Steam could answer, e.g. "Link to your trailer".
const steamSuggestion = (q: Q) => (isChoiceType(q.type) ? null : guessSteamField(q.label));
const moveToSteam = (q: Q, field: SteamField) => changeSteam(q, field);
const moveToOwn = (q: Q) => (q.steam = '');

// Switching to a choice type starts two empty options.
function onType(q: Q) {
  if (!isChoiceType(q.type)) return;
  while (q.options.length < 2) q.options.push('');
}
const addOption = (q: Q) => {
  if (q.options.length < MAX_OPTIONS) q.options.push('');
};
const removeOption = (q: Q, i: number) => q.options.splice(i, 1);
const moveOption = (q: Q, i: number, by: number) => {
  const j = i + by;
  if (j < 0 || j >= q.options.length) return;
  [q.options[i], q.options[j]] = [q.options[j], q.options[i]];
};

// The earliest closing date the picker allows: now, in the organiser's local time.
const minClose = (() => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
})();

function stepError(i: number): string {
  if (i === 0) {
    if (form.title.trim().length < 3) return 'Add an event title.';
    if (!form.closes_at) return 'Add a closing date for submissions.';
    if (new Date(form.closes_at).getTime() <= Date.now()) return 'The closing date must be in the future.';
    if (form.opens_at) {
      const opens = new Date(form.opens_at).getTime();
      if (opens <= Date.now()) return 'The opening date must be in the future, or leave it blank to open now.';
      if (opens >= new Date(form.closes_at).getTime()) return 'Submissions must open before they close.';
    }
  }
  return '';
}

async function go(i: number) {
  error.value = '';
  step.value = i;
  await nextTick();
  window.scrollTo({ top: (formEl.value?.getBoundingClientRect().top ?? 0) + window.scrollY - 80, behavior: 'smooth' });
}

// Enter or the main button: check this step, then go on, or create the event on the last step.
async function next() {
  if (formEl.value && !formEl.value.reportValidity()) return;
  error.value = stepError(step.value);
  if (error.value) return;
  if (step.value < STEPS.length - 1) return go(step.value + 1);
  submit();
}

async function submit() {
  const first = [0, 1].find((i) => stepError(i));
  if (first !== undefined) {
    await go(first);
    error.value = stepError(first);
    return;
  }
  error.value = '';
  loading.value = true;
  try {
    const res = await fetch('/api/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // datetime-local has no timezone: convert in the browser so the countdown matches the organiser's clock.
      // Steam questions go first, the order developers see them in.
      body: JSON.stringify({
        ...form,
        opens_at: form.opens_at ? new Date(form.opens_at).toISOString() : null,
        closes_at: new Date(form.closes_at).toISOString(),
        questions: [...steamQs.value, ...ownQs.value].map(({ label, type, required, steam, options }) =>
          isChoiceType(type)
            ? { label, type, required, steam: null, options: options.map((o) => o.trim()).filter(Boolean) }
            : { label, type, required, steam: steam || null },
        ),
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Something went wrong.');
    window.location.href = json.url; // The new event's dashboard
  } catch (e: any) {
    error.value = e.message;
    loading.value = false;
  }
}
</script>

<template>
  <form ref="formEl" class="card form" @submit.prevent="next">
    <Steps :steps="STEPS" :current="step" @go="go" />
    <p v-if="error" class="err">{{ error }}</p>

    <!-- Step 1: event details -->
    <template v-if="step === 0">
      <div class="field">
        <label for="title">Event title <span class="req">*</span></label>
        <input id="title" v-model="form.title" required minlength="3" maxlength="80" placeholder="Cozy Games Showcase 2027" />
      </div>

      <div class="field">
        <label for="description">Description</label>
        <textarea id="description" v-model="form.description" rows="3" maxlength="600" placeholder="What is the event, and who should apply?"></textarea>
      </div>

      <div class="grid">
        <div class="field">
          <label for="opens">Submissions open (optional)</label>
          <input id="opens" v-model="form.opens_at" type="datetime-local" :min="minClose" />
          <span class="hint">Leave blank to open straight away. Until then, developers see the form but can't submit.</span>
        </div>
        <div class="field">
          <label for="closes">Submissions close <span class="req">*</span></label>
          <input id="closes" v-model="form.closes_at" type="datetime-local" :min="minClose" required />
          <span class="hint">Your page counts down to this, and the lineup is revealed after it.</span>
        </div>
        <div class="field">
          <label for="max">Max submissions (optional)</label>
          <input id="max" v-model="form.max_submissions" type="number" min="1" :max="FREE_MAX_SUBMISSIONS" />
          <span class="hint">Free events take up to {{ FREE_MAX_SUBMISSIONS }} games.</span>
        </div>
      </div>

      <label class="check"><input v-model="form.allow_released" type="checkbox" /> Allow already released games</label>
    </template>

    <!-- Step 2: what Steam fills in -->
    <section v-else-if="step === 1" class="qs">
      <h2>About the game</h2>
      <p class="muted small">
        Developers start by entering their Steam app ID. We always get these from Steam:
      </p>
      <ul class="always">
        <li>Game title</li><li>Cover image</li><li>Developer</li><li>Release date</li>
      </ul>
      <p class="muted small">
        Want more from their Steam page? Add it here. Developers see it filled in and can edit it, so they don't type it twice.
      </p>

      <div v-for="q in steamQs" :key="q.key" class="q steam-q">
        <input v-model="q.label" required maxlength="200" :aria-label="`Question for ${STEAM_FIELDS[q.steam as SteamField]}`" />
        <select :value="q.steam" aria-label="Filled from Steam" @change="changeSteam(q, ($event.target as HTMLSelectElement).value as SteamField)">
          <option v-for="[key, name] in steamOptions" :key="key" :value="key">From Steam: {{ name }}</option>
        </select>
        <select v-model="q.required" aria-label="Required">
          <option :value="true">Required</option>
          <option :value="false">Optional</option>
        </select>
        <button type="button" class="btn btn-sm btn-ghost" @click="remove(q)">Remove</button>
        <p class="sub">
          <button type="button" class="link" @click="moveToOwn(q)">Developers answer this themselves instead</button>
        </p>
        <p v-if="q.note" class="note">{{ q.note }}</p>
      </div>

      <div v-if="unusedSteam.length" class="add-steam">
        <span class="muted small">Add from Steam:</span>
        <button v-for="[key, name] in unusedSteam" :key="key" type="button" class="chip add" :disabled="full" @click="addSteam(key)">+ {{ name }}</button>
      </div>
    </section>

    <!-- Step 3: the organiser's own questions -->
    <section v-else class="qs">
      <div class="head">
        <h2>Your questions</h2>
        <span class="muted small">{{ questions.length }} of {{ MAX_QUESTIONS }} questions</span>
      </div>
      <p class="muted small">Ask developers anything Steam doesn't cover.</p>

      <div class="q fixed" aria-label="Always included">
        <input value="Contact email" disabled aria-label="Contact email question" />
        <span class="fixed-tag">Email</span>
        <span class="fixed-tag">Required</span>
        <span class="fixed-tag ok">Already included</span>
        <p class="sub">Every developer gives a contact email. Only you see it, and we use it to tell them if they're accepted.</p>
      </div>

      <div v-for="(q, i) in ownQs" :key="q.key" class="q">
        <input v-model="q.label" required maxlength="200" placeholder="Question, e.g. Is your game family friendly?" :aria-label="`Question ${i + 1}`" />
        <select v-model="q.type" aria-label="Type" @change="onType(q)">
          <option v-for="[key, name] in typeOptions" :key="key" :value="key">{{ name }}</option>
        </select>
        <select v-model="q.required" aria-label="Required">
          <option :value="true">Required</option>
          <option :value="false">Optional</option>
        </select>
        <button type="button" class="btn btn-sm btn-ghost" @click="remove(q)">Remove</button>
        <div v-if="isChoiceType(q.type)" class="options">
          <div v-for="(o, j) in q.options" :key="j" class="option">
            <span class="mark" :class="q.type" aria-hidden="true">{{ q.type === 'dropdown' ? j + 1 + '.' : '' }}</span>
            <input v-model="q.options[j]" :maxlength="MAX_OPTION_LENGTH" :placeholder="`Option ${j + 1}`" :aria-label="`Question ${i + 1}, option ${j + 1}`" :required="j < 2" />
            <button type="button" class="btn btn-sm btn-ghost" :disabled="j === 0" :aria-label="`Move option ${j + 1} up`" @click="moveOption(q, j, -1)">↑</button>
            <button type="button" class="btn btn-sm btn-ghost" :disabled="j === q.options.length - 1" :aria-label="`Move option ${j + 1} down`" @click="moveOption(q, j, 1)">↓</button>
            <button type="button" class="btn btn-sm btn-ghost" :disabled="q.options.length <= 2" :aria-label="`Remove option ${j + 1}`" @click="removeOption(q, j)">✕</button>
          </div>
          <button type="button" class="btn btn-sm btn-ghost add-option" :disabled="q.options.length >= MAX_OPTIONS" @click="addOption(q)">Add option</button>
        </div>
        <p v-else-if="steamSuggestion(q)" class="sub">
          Steam can fill this in.
          <button type="button" class="link" @click="moveToSteam(q, steamSuggestion(q)!)">Move it to About the game</button>
        </p>
        <p v-if="q.note" class="note">{{ q.note }}</p>
      </div>

      <button type="button" class="btn btn-ghost add-q" :disabled="full" @click="addOwn">+ Add a question</button>
      <p v-if="full" class="muted small">That's the maximum of {{ MAX_QUESTIONS }} questions.</p>
    </section>

    <div class="nav">
      <button v-if="step > 0" type="button" class="btn btn-ghost btn-lg" @click="go(step - 1)">Back</button>
      <button class="btn btn-primary btn-lg" type="submit" :disabled="loading">
        {{ step < STEPS.length - 1 ? 'Next: ' + STEPS[step + 1] : loading ? 'Creating event…' : 'Create event' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 22px; margin-top: 12px; }
.qs { display: flex; flex-direction: column; gap: 12px; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
h2 { font-size: 20px; }
.small { font-size: 13px; }
.q { display: grid; grid-template-columns: 1fr auto auto auto; gap: 8px; align-items: center; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
.q select { padding: 9px 10px; font-size: 14px; }
.options { grid-column: 1 / -1; display: flex; flex-direction: column; gap: 6px; padding-left: 4px; }
.option { display: grid; grid-template-columns: 22px 1fr auto auto auto; gap: 6px; align-items: center; }
.option input { padding: 7px 10px; font-size: 14px; }
.mark { width: 14px; height: 14px; border: 2px solid var(--muted); border-radius: 50%; font-size: 12px; color: var(--muted); display: flex; align-items: center; justify-content: center; }
.mark.checkboxes { border-radius: 3px; }
.mark.dropdown { border: none; width: auto; }
.add-option { align-self: flex-start; margin-left: 28px; }
.note { grid-column: 1 / -1; margin: 0; font-size: 13px; color: var(--amber); }
.steam-q { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr) auto auto; }
.sub { grid-column: 1 / -1; margin: 0; font-size: 13px; color: var(--muted); }
.link { background: none; border: 0; padding: 0; font: inherit; color: var(--text); text-decoration: underline; cursor: pointer; }
.always { display: flex; flex-wrap: wrap; gap: 8px; list-style: none; margin: 0; padding: 0; }
.always li { font-size: 13px; font-weight: 600; border-radius: 999px; padding: 4px 12px; background: var(--ok-bg); color: var(--ok); border: 1px solid var(--ok-line); }
.add-steam { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.chip.add { border: 1px solid var(--line); cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; }
.chip.add:hover:not(:disabled) { color: var(--text); border-color: var(--amber); }
.fixed input { opacity: .8; }
.fixed-tag { font-size: 12px; font-weight: 600; border-radius: 999px; padding: 4px 10px; background: var(--chip); color: var(--muted); white-space: nowrap; }
.fixed-tag.ok { background: var(--ok-bg); color: var(--ok); }
.add-q { align-self: flex-start; }
.hint { font-size: 13px; color: var(--muted); }
.nav { display: flex; gap: 10px; flex-wrap: wrap; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
.check { display: flex; gap: 10px; align-items: center; }
.check input { width: auto; }
.err { background: #3A1818; color: #FF8F8F; border-radius: 10px; padding: 12px 14px; margin: 0; }
button:disabled { opacity: .6; cursor: not-allowed; }
@media (max-width: 640px) { .q { grid-template-columns: 1fr 1fr; } .q input { grid-column: 1 / -1; } }
</style>
