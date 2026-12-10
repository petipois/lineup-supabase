<script setup lang="ts">
import { ref } from 'vue';

const props = defineProps<{ next: string }>();

const mode = ref<'signin' | 'signup'>('signin');
const email = ref('');
const password = ref('');
const error = ref('');
const notice = ref('');
const loading = ref(false);

async function submit() {
  error.value = '';
  notice.value = '';
  loading.value = true;
  try {
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: mode.value, email: email.value, password: password.value }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Something went wrong.');
    if (json.confirm) {
      notice.value = 'Check your email to confirm your account, then sign in.';
      mode.value = 'signin';
      loading.value = false;
      return;
    }
    window.location.href = props.next;
  } catch (e: any) {
    error.value = e.message;
    loading.value = false;
  }
}
</script>

<template>
  <form class="card form" @submit.prevent="submit">
    <div class="tabs" role="tablist">
      <button type="button" class="tab" :class="{ on: mode === 'signin' }" @click="mode = 'signin'">Sign in</button>
      <button type="button" class="tab" :class="{ on: mode === 'signup' }" @click="mode = 'signup'">Create account</button>
    </div>

    <p v-if="error" class="err">{{ error }}</p>
    <p v-if="notice" class="ok">{{ notice }}</p>

    <div class="field">
      <label for="email">Email</label>
      <input id="email" v-model="email" type="email" autocomplete="email" required placeholder="you@example.com" />
    </div>
    <div class="field">
      <label for="password">Password</label>
      <input
        id="password"
        v-model="password"
        type="password"
        minlength="8"
        required
        :autocomplete="mode === 'signup' ? 'new-password' : 'current-password'"
      />
    </div>

    <button class="btn btn-primary btn-lg" type="submit" :disabled="loading">
      {{ loading ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in' }}
    </button>
  </form>
</template>

<style scoped>
.form { width: 100%; max-width: 420px; display: flex; flex-direction: column; gap: 18px; text-align: left; }
.tabs { display: flex; gap: 8px; }
.tab { flex: 1; background: transparent; color: var(--muted); border: 1px solid var(--line); border-radius: 10px; padding: 8px; font: inherit; cursor: pointer; }
.tab.on { background: var(--amber); border-color: var(--amber); color: #1A1206; font-weight: 600; }
.err { background: #3A1818; color: #FF8F8F; border-radius: 10px; padding: 12px 14px; margin: 0; }
.ok { background: #12301F; color: #7EE0A1; border-radius: 10px; padding: 12px 14px; margin: 0; }
button:disabled { opacity: .6; cursor: not-allowed; }
</style>