<script setup lang="ts">
import { onMounted, ref } from 'vue';
import NewEventForm from './NewEventForm.vue';
import type { ImportedForm } from '../lib/googleForm';
import { MAX_QUESTIONS } from '../lib/questions';

// First step of creating an event: start from a Google Form, or from scratch.
const step = ref<'choose' | 'import' | 'create'>('choose');
// The home page links to /new?start=import to open the import step directly.
onMounted(() => {
  if (new URLSearchParams(location.search).get('start') === 'import') step.value = 'import';
});
const imported = ref<ImportedForm | null>(null);
const link = ref('');
const error = ref('');
const loading = ref(false);

function start(choice: 'import' | 'create') {
  error.value = '';
  imported.value = null;
  step.value = choice;
}

async function importForm() {
  error.value = '';
  loading.value = true;
  try {
    const res = await fetch('/api/google-form', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: link.value }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Something went wrong.');
    imported.value = json;
    step.value = 'create';
  } catch (e: any) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

function summary() {
  const f = imported.value;
  if (!f) return '';
  const n = f.questions.length;
  const flagged = f.questions.filter((q) => q.note).length;
  return [
    `Imported ${n} question${n === 1 ? '' : 's'} from your Google Form.`,
    flagged ? `${flagged} didn't have a matching type, so check the ones marked below.` : '',
    f.skipped ? `${f.skipped} left out (Lineup takes up to ${MAX_QUESTIONS} questions, and no images or videos).` : '',
    'Review it, add your closing date, then create your event.',
  ].filter(Boolean).join(' ');
}
</script>

<template>
  <div v-if="step === 'choose'" class="choices">
    <button type="button" class="card choice" @click="start('import')">
      <span class="choice-title">Import from Google Form</span>
      <span class="muted">Already collecting submissions in Google Forms? Paste the link and we'll bring your questions across.</span>
    </button>
    <button type="button" class="card choice" @click="start('create')">
      <span class="choice-title">Create your own</span>
      <span class="muted">Start from a blank form and write your questions here.</span>
    </button>
  </div>

  <form v-else-if="step === 'import'" class="card import" @submit.prevent="importForm">
    <button type="button" class="back" @click="step = 'choose'">← Back</button>
    <h2>Import from Google Form</h2>
    <p v-if="error" class="err">
      {{ error }}
      <button type="button" class="link" @click="start('create')">Fill the form in by hand</button>
    </p>
    <div class="field">
      <label for="gform">Google Form link</label>
      <input id="gform" v-model="link" type="url" required placeholder="https://docs.google.com/forms/d/e/…/viewform" />
      <span class="hint">
        Use the link from the form's Send button, or forms.gle short link. The form must accept responses from anyone,
        without a Google sign-in. You can edit everything before your event goes live.
      </span>
    </div>
    <button class="btn btn-primary" type="submit" :disabled="loading">
      {{ loading ? 'Reading your form…' : 'Import questions' }}
    </button>
  </form>

  <div v-else class="create">
    <button type="button" class="back" @click="step = 'choose'">← Back</button>
    <p v-if="imported" class="imported">{{ summary() }}</p>
    <NewEventForm :key="imported ? 'imported' : 'blank'" :initial="imported" />
  </div>
</template>

<style scoped>
.choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-top: 12px; }
.choice { display: flex; flex-direction: column; gap: 8px; text-align: left; font: inherit; color: var(--text); cursor: pointer; }
.choice:hover { border-color: var(--amber); }
.choice-title { font-size: 20px; font-weight: 600; }
.import { display: flex; flex-direction: column; gap: 18px; margin-top: 12px; }
h2 { font-size: 20px; }
.back, .link { background: none; border: 0; padding: 0; font: inherit; color: var(--muted); cursor: pointer; align-self: flex-start; }
.link { color: inherit; text-decoration: underline; margin-left: 4px; }
.back:hover { color: var(--text); }
.create { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; }
.imported { margin: 0; padding: 12px 14px; border-radius: 10px; background: var(--ok-bg); color: var(--ok); border: 1px solid var(--ok-line); }
.err { background: #3A1818; color: #FF8F8F; border-radius: 10px; padding: 12px 14px; margin: 0; }
button:disabled { opacity: .6; cursor: not-allowed; }
</style>
