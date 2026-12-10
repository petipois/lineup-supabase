<script setup lang="ts">
import { ref, watch } from 'vue';

type Field = { id: string; label: string; kind: 'text' | 'longtext' | 'url'; required: boolean };
const props = defineProps<{ slug: string; fields: Field[] }>();

const steam = ref('');
const game = ref<any>(null);
const steamError = ref('');
const fetching = ref(false);
const email = ref('');
const answers = ref<Record<string, string>>({});
const submitting = ref(false);
const error = ref('');
const done = ref(false);

let timer: ReturnType<typeof setTimeout>;

// Autofill: as soon as the input looks like a store link or app ID, fetch the game.
watch(steam, (v) => {
  clearTimeout(timer);
  game.value = null;
  steamError.value = '';
  if (!/app\/\d+|^\s*\d+\s*$/.test(v)) return;
  timer = setTimeout(fetchGame, 350);
});

async function fetchGame() {
  fetching.value = true;
  try {
    const res = await fetch('/api/steam?q=' + encodeURIComponent(steam.value));
    if (!res.ok) throw new Error();
    game.value = await res.json();
  } catch {
    steamError.value = "We couldn't find that game on Steam.";
  } finally {
    fetching.value = false;
  }
}

async function submit() {
  error.value = '';
  submitting.value = true;
  try {
    const res = await fetch('/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: props.slug, steam: steam.value, email: email.value, answers: answers.value }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Something went wrong.');
    done.value = true;
  } catch (e: any) {
    error.value = e.message;
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="card form">
    <h2>Submit your game</h2>

    <div v-if="done" class="done">
      <p class="ok">Submitted. We'll email you when the organiser decides.</p>
      <p class="muted">You can close this page.</p>
    </div>

    <form v-else class="form" @submit.prevent="submit">
      <div class="field">
        <label for="steam">Steam store link or app ID</label>
        <input id="steam" v-model="steam" type="text" placeholder="store.steampowered.com/app/…" autocomplete="off" />
        <span v-if="fetching" class="hint">Fetching from Steam…</span>
        <span v-if="steamError" class="hint bad">{{ steamError }}</span>
      </div>

      <div v-if="game" class="preview">
        <div class="capsule thumb"><img :src="game.header_image" :alt="game.game_name" /></div>
        <div class="meta">
          <div class="name">{{ game.game_name }}</div>
          <div class="hint">{{ game.developers }} · {{ game.release_date }}</div>
          <div class="hint ok">Filled in from Steam</div>
        </div>
      </div>

      <div class="field">
        <label for="email">Contact email <span class="req">*</span></label>
        <input id="email" v-model="email" type="email" placeholder="you@studio.com" required />
        <span class="hint">Only the organiser sees this. We'll email you if you're accepted or not.</span>
      </div>

      <div v-for="f in fields" :key="f.id" class="field">
        <label :for="'f-' + f.id">{{ f.label }} <span v-if="f.required" class="req">*</span></label>
        <textarea v-if="f.kind === 'longtext'" :id="'f-' + f.id" v-model="answers[f.id]" rows="4" :required="f.required"></textarea>
        <input v-else :id="'f-' + f.id" v-model="answers[f.id]" :type="'text'" :placeholder="f.kind === 'url' ? 'https://' : ''" :required="f.required" />
      </div>

      <p v-if="error" class="hint bad">{{ error }}</p>
      <button class="btn btn-primary btn-lg" type="submit" :disabled="submitting || !game">
        {{ submitting ? 'Submitting…' : 'Submit game' }}
      </button>
      <p class="hint">No account needed. Submitting is free.</p>
    </form>
  </div>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 22px; }
h2 { font-size: 24px; }
.preview { display: flex; gap: 14px; align-items: center; background: var(--bg); border: 1px solid var(--line); border-radius: 12px; padding: 14px; }
.thumb { flex: none; width: 128px; }
.name { font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 18px; }
.hint { font-size: 13px; color: var(--muted); }
.hint.ok, .ok { color: var(--ok); }
.hint.bad { color: var(--bad); }
button:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
