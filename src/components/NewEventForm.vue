<script setup lang="ts">
import { reactive, ref } from 'vue';

type Q = { label: string; type: 'text' | 'longtext' | 'url'; required: boolean };

const form = reactive({
  title: '',
  description: '',
  closes_at: '',
  max_submissions: '' as string | number,
  allow_released: true,
});
const questions = ref<Q[]>([{ label: '', type: 'text', required: true }]);
const error = ref('');
const loading = ref(false);

const add = () => {
  if (questions.value.length < 12) questions.value.push({ label: '', type: 'text', required: true });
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
        questions: questions.value,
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
      <p class="muted small">Steam details and a contact email are always collected. Up to 12 questions.</p>

      <div v-for="(q, i) in questions" :key="i" class="q">
        <input v-model="q.label" maxlength="200" placeholder="Question, e.g. Why should we pick your game?" :aria-label="`Question ${i + 1}`" />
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
.q { display: grid; grid-template-columns: 1fr auto auto auto; gap: 8px; align-items: center; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
.check { display: flex; gap: 10px; align-items: center; }
.check input { width: auto; }
.err { background: #3A1818; color: #FF8F8F; border-radius: 10px; padding: 12px 14px; margin: 0; }
button:disabled { opacity: .6; cursor: not-allowed; }
@media (max-width: 640px) { .q { grid-template-columns: 1fr 1fr; } .q input { grid-column: 1 / -1; } }
</style>
