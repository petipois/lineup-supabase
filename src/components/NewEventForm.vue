<script setup lang="ts">
import { reactive, ref } from 'vue';
import { STEAM_FIELDS, guessSteamField, type SteamField } from '../lib/steam';
import type { ImportedForm } from '../lib/googleForm';
import { QUESTION_TYPES, MAX_OPTIONS, MAX_OPTION_LENGTH, isChoiceType, type QuestionType } from '../lib/questions';

/** Prefill from a Google Form import. Without it the form starts empty. */
const props = defineProps<{ initial?: ImportedForm | null }>();

type Q = {
  label: string;
  type: QuestionType;
  required: boolean;
  /** Choices for pick one, checkboxes and dropdown questions. */
  options: string[];
  steam: SteamField | '';
  /** True once the organiser picks a Steam source themselves: stop guessing from the label. */
  steamPicked?: boolean;
  /** Import warning, e.g. a multiple choice question that became short text. */
  note?: string;
};
const steamOptions = Object.entries(STEAM_FIELDS) as [SteamField, string][];
const urlFields: SteamField[] = ['website', 'store_url', 'trailer', 'screenshot'];
const longFields: SteamField[] = ['about'];

// Suggest a Steam source from the question's wording until the organiser chooses one.
function onLabel(q: Q) {
  if (q.steamPicked || isChoiceType(q.type)) return;
  q.steam = guessSteamField(q.label) ?? '';
  if (q.steam) q.type = urlFields.includes(q.steam) ? 'url' : longFields.includes(q.steam) ? 'longtext' : q.type;
}
const blank = (): Q => ({ label: '', type: 'text', required: true, steam: '', options: [] });
const typeOptions = Object.entries(QUESTION_TYPES) as [QuestionType, string][];

// Switching to a choice type starts two empty options and drops any Steam link.
function onType(q: Q) {
  if (!isChoiceType(q.type)) return;
  q.steam = '';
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

// Imported questions get the same Steam suggestion as typed ones. A Steam match sets the type,
// except a long text question stays long.
function fromImport(q: ImportedForm['questions'][number]): Q {
  const out: Q = { label: q.label, type: q.type, required: q.required, steam: '', options: [...(q.options ?? [])], note: q.note };
  const type = q.type;
  onLabel(out);
  if (type === 'longtext') out.type = 'longtext';
  return out;
}

const form = reactive({
  title: props.initial?.title ?? '',
  description: props.initial?.description ?? '',
  closes_at: '',
  max_submissions: '' as string | number,
  allow_released: true,
});
const questions = ref<Q[]>(props.initial ? props.initial.questions.map(fromImport) : [blank()]);
const error = ref('');
const loading = ref(false);

const add = () => {
  if (questions.value.length < 12) questions.value.push(blank());
};
const remove = (i: number) => questions.value.splice(i, 1);

async function submit() {
  error.value = '';
  loading.value = true;
  try {
    const res = await fetch('/api/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // datetime-local has no timezone: convert in the browser so the countdown matches the organiser's clock.
      body: JSON.stringify({
        ...form,
        closes_at: form.closes_at ? new Date(form.closes_at).toISOString() : '',
        questions: questions.value.map(({ label, type, required, steam, options }) =>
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
  <form class="card form" @submit.prevent="submit">
    <p v-if="error" class="err">{{ error }}</p>

    <div class="field">
      <label for="title">Event title <span class="req">*</span></label>
      <input id="title" v-model="form.title" required minlength="3" maxlength="80" placeholder="Cozy Games Showcase 2027" />
    </div>

    <div class="field">
      <label for="description">Description</label>
      <textarea id="description" v-model="form.description" rows="3" maxlength="600" placeholder="What is the event, and who should apply?"></textarea>
    </div>

    <div class="qs">
      <div class="head">
        <h2>Questions for developers</h2>
        <button type="button" class="btn btn-sm btn-ghost" :disabled="questions.length >= 12" @click="add">Add question</button>
      </div>
      <p class="muted small">
        Developers enter their Steam app ID. We always collect the game's name, image and developer, plus a contact email.
        Link a question to Steam and it fills itself in; developers answer the rest. Up to 12 questions.
      </p>

      <div v-for="(q, i) in questions" :key="i" class="q">
        <input v-model="q.label" maxlength="200" placeholder="Question, e.g. Link to your trailer" :aria-label="`Question ${i + 1}`" @input="onLabel(q)" />
        <select v-model="q.type" aria-label="Type" @change="onType(q)">
          <option v-for="[key, name] in typeOptions" :key="key" :value="key">{{ name }}</option>
        </select>
        <select v-model="q.required" aria-label="Required">
          <option :value="true">Required</option>
          <option :value="false">Optional</option>
        </select>
        <button type="button" class="btn btn-sm btn-ghost" @click="remove(i)">Remove</button>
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
        <label v-else class="steam-src" :class="{ on: q.steam }">
          <span>Fill from Steam</span>
          <select v-model="q.steam" :aria-label="`Fill question ${i + 1} from Steam`" @change="q.steamPicked = true">
            <option value="">No, developers answer</option>
            <option v-for="[key, name] in steamOptions" :key="key" :value="key">{{ name }}</option>
          </select>
        </label>
        <p v-if="q.note" class="note">{{ q.note }}</p>
      </div>
      <p v-if="!questions.length" class="muted small">No custom questions.</p>
    </div>

    <div class="grid">
      <div class="field">
        <label for="closes">Closes (optional)</label>
        <input id="closes" v-model="form.closes_at" type="datetime-local" />
      </div>
      <div class="field">
        <label for="max">Max submissions (optional)</label>
        <input id="max" v-model="form.max_submissions" type="number" min="1" max="5000" />
      </div>
    </div>

    <label class="check"><input v-model="form.allow_released" type="checkbox" /> Allow already released games</label>

    <button class="btn btn-primary btn-lg" type="submit" :disabled="loading">
      {{ loading ? 'Creating event…' : 'Create event' }}
    </button>
  </form>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 22px; margin-top: 12px; }
.qs { display: flex; flex-direction: column; gap: 12px; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
h2 { font-size: 20px; }
.small { font-size: 13px; }
.q { display: grid; grid-template-columns: 1fr auto auto auto; gap: 8px; align-items: center; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
.steam-src { grid-column: 1 / -1; display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--muted); }
.q select { padding: 9px 10px; font-size: 14px; }
.steam-src select { width: auto; font-size: 13px; padding: 6px 10px; }
.steam-src.on span { color: var(--ok); }
.options { grid-column: 1 / -1; display: flex; flex-direction: column; gap: 6px; padding-left: 4px; }
.option { display: grid; grid-template-columns: 22px 1fr auto auto auto; gap: 6px; align-items: center; }
.option input { padding: 7px 10px; font-size: 14px; }
.mark { width: 14px; height: 14px; border: 2px solid var(--muted); border-radius: 50%; font-size: 12px; color: var(--muted); display: flex; align-items: center; justify-content: center; }
.mark.checkboxes { border-radius: 3px; }
.mark.dropdown { border: none; width: auto; }
.add-option { align-self: flex-start; margin-left: 28px; }
.note { grid-column: 1 / -1; margin: 0; font-size: 13px; color: var(--amber); }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
.check { display: flex; gap: 10px; align-items: center; }
.check input { width: auto; }
.err { background: #3A1818; color: #FF8F8F; border-radius: 10px; padding: 12px 14px; margin: 0; }
button:disabled { opacity: .6; cursor: not-allowed; }
@media (max-width: 640px) { .q { grid-template-columns: 1fr 1fr; } .q input { grid-column: 1 / -1; } }
</style>
