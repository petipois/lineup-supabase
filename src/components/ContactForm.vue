<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';

const props = defineProps<{
  topics: Record<string, string>;
  /** Prefilled when an organiser is signed in. */
  name?: string | null;
  email?: string | null;
  /** Preselect a topic, e.g. /contact?topic=privacy. */
  topic?: string | null;
  maxLength: number;
}>();

const form = reactive({
  name: props.name ?? '',
  email: props.email ?? '',
  topic: props.topic && props.topic in props.topics ? props.topic : '',
  message: '',
  // Honeypot: hidden from people, so only bots fill it in.
  website: '',
});
const started = ref(0);
const sending = ref(false);
const sent = ref(false);
const error = ref('');

onMounted(() => (started.value = Date.now()));

async function submit() {
  error.value = '';
  if (!form.topic) return (error.value = 'Pick what your message is about.');
  sending.value = true;
  try {
    const res = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...form, started: started.value, page: document.referrer || null }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Your message could not be sent. Please try again.');
    sent.value = true;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    sending.value = false;
  }
}

function again() {
  form.message = '';
  sent.value = false;
  started.value = Date.now();
}
</script>

<template>
  <div class="card">
    <div v-if="sent" class="thanks" role="status">
      <div class="tick" aria-hidden="true">✓</div>
      <h2>Thanks, {{ form.name.split(' ')[0] }}!</h2>
      <p class="muted">Your message is on its way. We'll reply to {{ form.email }}, usually within a few days.</p>
      <button type="button" class="btn btn-ghost" @click="again">Send another message</button>
    </div>

    <form v-else class="form" novalidate @submit.prevent="submit">
      <div class="two">
        <div class="field">
          <label for="c-name">Your name</label>
          <input id="c-name" v-model="form.name" type="text" autocomplete="name" maxlength="100" required />
        </div>
        <div class="field">
          <label for="c-email">Email</label>
          <input id="c-email" v-model="form.email" type="email" autocomplete="email" maxlength="254" required />
        </div>
      </div>

      <fieldset>
        <legend>What's it about?</legend>
        <div class="choices">
          <label v-for="(text, value) in topics" :key="value" class="choice" :class="{ on: form.topic === value }">
            <input v-model="form.topic" type="radio" name="topic" :value="value" />{{ text }}
          </label>
        </div>
      </fieldset>

      <div class="field">
        <label for="c-message">Message</label>
        <textarea id="c-message" v-model="form.message" rows="7" :maxlength="maxLength" required placeholder="If it's about an event, include its link so we can find it."></textarea>
        <span class="hint count">{{ form.message.length }} / {{ maxLength }}</span>
      </div>

      <div class="hp" aria-hidden="true">
        <label for="c-website">Leave this empty</label>
        <input id="c-website" v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off" />
      </div>

      <p v-if="error" class="err" role="alert">{{ error }}</p>

      <div class="actions">
        <p class="hint muted">We only use your details to reply. See our <a href="/privacy">privacy policy</a>.</p>
        <button type="submit" class="btn btn-primary" :disabled="sending">{{ sending ? 'Sending…' : 'Send message' }}</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 20px; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
legend { padding: 0; margin-bottom: 8px; font-size: 14px; font-weight: 500; }
.choices { display: flex; flex-wrap: wrap; gap: 8px; }
.choice { position: relative; display: inline-flex; align-items: center; border: 1px solid var(--line); border-radius: 999px; padding: 7px 14px; font-size: 14px; cursor: pointer; user-select: none; }
.choice input { position: absolute; opacity: 0; pointer-events: none; }
.choice.on { border-color: var(--amber); background: rgba(255, 181, 74, 0.12); color: var(--amber); }
.choice:focus-within { outline: 2px solid var(--amber); outline-offset: 1px; }
.count { align-self: flex-end; margin-top: -2px; }
.hp { position: absolute; left: -10000px; width: 1px; height: 1px; overflow: hidden; }
.err { background: var(--bad-bg); color: var(--bad); border-radius: 10px; padding: 10px 12px; margin: 0; font-size: 14px; }
.actions { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.actions .hint { font-size: 13px; }
.actions a { color: var(--text); text-decoration: underline; }
.thanks { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; padding: 24px 4px; }
.thanks h2 { font-size: 24px; }
.tick { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: var(--ok-bg); color: var(--ok); font-size: 26px; }
button:disabled { opacity: 0.6; cursor: not-allowed; }
@media (max-width: 560px) { .two { grid-template-columns: 1fr; } .actions .btn { width: 100%; } }
</style>
