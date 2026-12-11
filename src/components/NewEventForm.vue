<script setup lang="ts">
import { reactive, ref } from 'vue';
import { STEAM_FIELDS, guessSteamField, type SteamField } from '../lib/steam';
import type { ImportedForm } from '../lib/googleForm';

/** Prefill from a Google Form import. Without it the form starts empty. */
const props = defineProps<{ initial?: ImportedForm | null }>();

type Q = {
  label: string;
  type: 'text' | 'longtext' | 'url';
  required: boolean;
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
  if (q.steamPicked) return;
  q.steam = guessSteamField(q.label) ?? '';
  if (q.steam) q.type = urlFields.includes(q.steam) ? 'url' : longFields.includes(q.steam) ? 'longtext' : q.type;
}
const blank = (): Q => ({ label: '', type: 'text', required: true, steam: '' });

// Imported questions get the same Steam suggestion as typed ones. A Steam match sets the type,
// except a long text question stays long.
function fromImport(q: ImportedForm['questions'][number]): Q {
  const out: Q = { label: q.label, type: q.type, required: q.required, steam: '', note: q.note };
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
        questions: questions.value.map(({ label, type, required, steam }) => ({ label, type, required, steam: steam || null })),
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
        <select v-model="q.type" aria-label="Type">
          <option value="text">Short text</option>
          <option value="longtext">Long text</option>
          <option value="url">URL</option>
        </select>
        <select v-model="q.required" aria-label="Required">
          <option :value="true">Required</option>
          <option :value="false">Optional</option>
        </select>
        <button type="button" class="btn btn-sm btn-ghost" @click="remove(i)">Remove</button>
        <label class="steam-src" :class="{ on: q.steam }">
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
.note { grid-column: 1 / -1; margin: 0; font-size: 13px; color: var(--amber); }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
.check { display: flex; gap: 10px; align-items: center; }
.check input { width: auto; }
.err { background: #3A1818; color: #FF8F8F; border-radius: 10px; padding: 12px 14px; margin: 0; }
button:disabled { opacity: .6; cursor: not-allowed; }
@media (max-width: 640px) { .q { grid-template-columns: 1fr 1fr; } .q input { grid-column: 1 / -1; } }
</style>
