<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Steps from './Steps.vue';
import { STEAM_FIELDS, type SteamField } from '../lib/steam';
import type { QuestionType } from '../lib/questions';
import { FREE_PLAN_EMAILS } from '../lib/plans';

type Field = { id: string; label: string; kind: QuestionType; required: boolean; steam: SteamField | null; options?: string[] };
type Game = {
  steam_app_id: number;
  game_name: string;
  header_image: string;
  release_date: string;
  developers: string;
  details: Record<SteamField, string>;
};
// preview: the organiser viewing their own event sees the real form, but it won't send (the submit route refuses them too).
const props = defineProps<{ slug: string; fields: Field[]; recaptchaSiteKey?: string; opensAt?: string | null; preview?: boolean }>();

// Before an optional opening date the form can be filled in but the submit button is hidden.
// The server refuses early entries too; this only checks the browser's clock so the button appears on time.
const opensAtMs = props.opensAt ? new Date(props.opensAt).getTime() : 0;
const now = ref(Date.now());
const notOpen = computed(() => opensAtMs > now.value);
const opensText = props.opensAt ? new Date(props.opensAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
let openTimer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  now.value = Date.now();
  if (!notOpen.value) return;
  openTimer = setInterval(() => {
    now.value = Date.now();
    if (!notOpen.value) clearInterval(openTimer);
  }, 1000);
});
onBeforeUnmount(() => openTimer && clearInterval(openTimer));

const steam = ref('');
const game = ref<Game | null>(null);
const steamError = ref('');
const fetching = ref(false);
const email = ref('');
// Text for most questions; a list of ticked options for checkboxes.
const answers = ref<Record<string, any>>(
  Object.fromEntries(props.fields.filter((f) => f.kind === 'checkboxes').map((f) => [f.id, [] as string[]])),
);
// Two steps: about the game (Steam app ID and what Steam fills in), then the organiser's questions.
const STEPS = ['About the game', 'Your questions'];
const step = ref(0);
const formEl = ref<HTMLFormElement | null>(null);
const submitting = ref(false);
const error = ref('');
const done = ref(false);

const steamFields = computed(() => props.fields.filter((f) => f.steam));
const ownFields = computed(() => props.fields.filter((f) => !f.steam));
// Steam details that are usually a paragraph or more.
const longSteam: SteamField[] = ['description', 'about', 'features'];

/* ───── Steam app ID → game details ───── */

let timer: ReturnType<typeof setTimeout>;
let lastFetched = '';
watch(steam, (raw) => {
  clearTimeout(timer);
  steamError.value = '';
  const v = raw.trim();
  if (!v) return (game.value = null);
  if (!/^\d+$/.test(v)) {
    game.value = null;
    steamError.value = /app\/\d+/.test(v)
      ? 'Enter just the app ID: the number after /app/ in your store link.'
      : 'Your Steam app ID is numbers only.';
    return;
  }
  if (v === lastFetched) return;
  timer = setTimeout(fetchGame, 400);
});

// What autofill last put in each field, so a new game replaces it but never the developer's own edits.
const autofilled: Record<string, string> = {};

async function fetchGame() {
  const id = steam.value.trim();
  fetching.value = true;
  try {
    const res = await fetch('/api/steam?q=' + encodeURIComponent(id));
    if (!res.ok) throw new Error();
    const g: Game = await res.json();
    if (steam.value.trim() !== id) return; // Typed something else meanwhile.
    lastFetched = id;
    game.value = g;
    for (const f of steamFields.value) {
      const current = answers.value[f.id] ?? '';
      if (!current || current === autofilled[f.id]) {
        answers.value[f.id] = g.details[f.steam!] ?? '';
        autofilled[f.id] = answers.value[f.id];
      }
    }
  } catch {
    game.value = null;
    steamError.value = "We couldn't find that app ID on Steam.";
  } finally {
    fetching.value = false;
  }
}

/* ───── reCAPTCHA v2 checkbox ───── */

const captchaEl = ref<HTMLElement | null>(null);
const captcha = ref('');
let widgetId: number | null = null;
declare global {
  interface Window { grecaptcha?: any; __lineupCaptchaReady?: () => void }
}

function renderCaptcha() {
  if (!captchaEl.value || widgetId !== null || !window.grecaptcha?.render) return;
  widgetId = window.grecaptcha.render(captchaEl.value, {
    sitekey: props.recaptchaSiteKey,
    theme: 'dark',
    callback: (t: string) => (captcha.value = t),
    'expired-callback': () => (captcha.value = ''),
    'error-callback': () => (captcha.value = ''),
  });
}
function resetCaptcha() {
  captcha.value = '';
  if (widgetId !== null) window.grecaptcha?.reset(widgetId);
}

onMounted(() => {
  if (!props.recaptchaSiteKey) return;
  if (window.grecaptcha?.render) return renderCaptcha();
  window.__lineupCaptchaReady = renderCaptcha;
  if (!document.getElementById('recaptcha-js')) {
    const s = document.createElement('script');
    s.id = 'recaptcha-js';
    s.src = 'https://www.google.com/recaptcha/api.js?onload=__lineupCaptchaReady&render=explicit';
    s.async = true;
    s.defer = true;
    document.head.appendChild(s);
  }
});

const needsCaptcha = computed(() => !!props.recaptchaSiteKey);
// Buttons stay clickable (only blocked while sending): a greyed-out button with no reason given
// reads as "there's no submit button". next() and submit() say what's missing instead.

/* ───── steps and submit ───── */

async function go(i: number) {
  error.value = '';
  step.value = i;
  await nextTick();
  window.scrollTo({ top: (formEl.value?.getBoundingClientRect().top ?? 0) + window.scrollY - 80, behavior: 'smooth' });
}

// Enter or the main button: check this step, then go on, or submit on the last step.
function next() {
  if (formEl.value && !formEl.value.reportValidity()) return;
  if (step.value === 0) {
    if (!game.value) return (error.value = fetching.value ? 'Still fetching your game from Steam…' : 'Enter your Steam app ID first.');
    return go(1);
  }
  submit();
}

async function submit() {
  error.value = '';
  if (!game.value) return go(0);
  if (notOpen.value) return; // Enter on the last step before opening: nothing to send yet.
  // Browsers can't require "at least one" checkbox, so check those here.
  const unticked = props.fields.find((f) => f.kind === 'checkboxes' && f.required && !answers.value[f.id]?.length);
  if (unticked) return (error.value = `Tick at least one option for "${unticked.label}".`);
  if (needsCaptcha.value && !captcha.value) return (error.value = 'Please tick "I\'m not a robot".');
  if (props.preview) return (error.value = "This is a preview: you run this event, so you can't submit to it. Developers who open this page can.");
  submitting.value = true;
  try {
    const res = await fetch('/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        slug: props.slug,
        steam: steam.value.trim(),
        email: email.value,
        answers: answers.value,
        captcha: captcha.value,
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? 'Something went wrong.');
    done.value = true;
  } catch (e: any) {
    error.value = e.message;
    resetCaptcha(); // Tokens are single use.
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="card form">
    <h2>Submit your game</h2>

    <div v-if="done" class="done">
      <p class="ok">{{ FREE_PLAN_EMAILS ? "Submitted. We'll email you when the organiser decides." : 'Submitted. The organiser has your game and will be in touch.' }}</p>
      <p class="muted">You can close this page.</p>
    </div>

    <form v-else ref="formEl" class="form" @submit.prevent="next">
      <Steps :steps="STEPS" :current="step" @go="go" />
      <p v-if="preview" class="preview-banner">Preview: this is the form developers see. Try it out, but it won't send while you're signed in as the organiser.</p>
      <!-- Said up front, so nobody fills in the whole form before finding out it can't be sent yet. -->
      <p v-if="notOpen" class="opens-banner" data-allow-mismatch="text">Submissions open on {{ opensText }}. Come back then to send your game.</p>

      <template v-if="step === 0">
        <div class="field">
          <label for="steam">Steam app ID <span class="req">*</span></label>
          <input
            id="steam"
            v-model="steam"
            type="text"
            inputmode="numeric"
            pattern="\d+"
            placeholder="e.g. 2871040"
            autocomplete="off"
            required
          />
          <span v-if="fetching" class="hint">Fetching from Steam…</span>
          <span v-else-if="steamError" class="hint bad">{{ steamError }}</span>
          <span v-else-if="!game" class="hint">The number in your store link: store.steampowered.com/app/<b>2871040</b>/…</span>
        </div>

        <div v-if="game" class="preview">
          <div class="capsule thumb"><img :src="game.header_image" :alt="game.game_name" /></div>
          <div class="meta">
            <div class="name">{{ game.game_name }}</div>
            <div class="hint">{{ game.developers }} · {{ game.release_date }}</div>
            <div class="hint ok">Filled in from Steam</div>
          </div>
        </div>

        <section v-if="game && steamFields.length" class="group">
          <h3>More from your Steam page</h3>
          <p class="hint">Check these and edit if needed.</p>
          <div v-for="f in steamFields" :key="f.id" class="field">
            <label :for="'f-' + f.id">
              {{ f.label }} <span v-if="f.required" class="req">*</span>
              <span class="tag" :class="answers[f.id] ? 'ok' : 'missing'">
                {{ answers[f.id] ? 'From Steam' : 'Not on Steam' }}
              </span>
            </label>
            <textarea
              v-if="f.kind === 'longtext' || longSteam.includes(f.steam!)"
              :id="'f-' + f.id"
              v-model="answers[f.id]"
              rows="4"
              :required="f.required"
            ></textarea>
            <input v-else :id="'f-' + f.id" v-model="answers[f.id]" type="text" :placeholder="f.kind === 'url' ? 'https://' : ''" :required="f.required" />
            <span v-if="!answers[f.id]" class="hint">Steam has no {{ STEAM_FIELDS[f.steam!].toLowerCase() }} for this game. Please answer it yourself.</span>
          </div>
        </section>

      </template>

      <section v-else class="group">
        <div v-if="game" class="preview small">
          <div class="capsule thumb"><img :src="game.header_image" :alt="game.game_name" /></div>
          <div class="meta">
            <div class="name">{{ game.game_name }}</div>
            <button type="button" class="link" @click="go(0)">Change game or Steam details</button>
          </div>
        </div>
        <div class="field">
          <label for="email">Contact email <span class="req">*</span></label>
          <input id="email" v-model="email" type="email" placeholder="you@studio.com" autocomplete="email" required />
          <span class="hint">{{ FREE_PLAN_EMAILS ? "Only the organiser sees this. We'll email you if you're accepted or not." : 'Only the organiser sees this, so they can contact you about your game.' }}</span>
        </div>

        <template v-for="f in ownFields" :key="f.id">
        <fieldset v-if="f.kind === 'choice' || f.kind === 'checkboxes'" class="field choices">
          <legend>{{ f.label }} <span v-if="f.required" class="req">*</span></legend>
          <span v-if="f.kind === 'checkboxes'" class="hint">Tick all that apply.</span>
          <label v-for="o in f.options" :key="o" class="choice">
            <input
              v-if="f.kind === 'choice'"
              v-model="answers[f.id]"
              type="radio"
              :name="'f-' + f.id"
              :value="o"
              :required="f.required"
            />
            <input v-else v-model="answers[f.id]" type="checkbox" :value="o" />
            <span>{{ o }}</span>
          </label>
        </fieldset>
        <div v-else class="field">
          <label :for="'f-' + f.id">{{ f.label }} <span v-if="f.required" class="req">*</span></label>
          <select v-if="f.kind === 'dropdown'" :id="'f-' + f.id" v-model="answers[f.id]" :required="f.required">
            <option value="">Choose…</option>
            <option v-for="o in f.options" :key="o" :value="o">{{ o }}</option>
          </select>
          <textarea v-else-if="f.kind === 'longtext'" :id="'f-' + f.id" v-model="answers[f.id]" rows="4" :required="f.required"></textarea>
          <input v-else :id="'f-' + f.id" v-model="answers[f.id]" :type="f.kind === 'url' ? 'url' : 'text'" :placeholder="f.kind === 'url' ? 'https://' : ''" :required="f.required" />
        </div>
        </template>
      </section>

      <!-- Kept in the page on both steps so the reCAPTCHA widget isn't lost when going back. -->
      <div v-if="needsCaptcha" v-show="step === 1" ref="captchaEl" class="captcha"></div>

      <p v-if="error" class="hint bad">{{ error }}</p>
      <div class="nav">
        <button v-if="step > 0" type="button" class="btn btn-ghost btn-lg" @click="go(0)">Back</button>
        <button v-if="step === 0" class="btn btn-primary btn-lg" type="submit" :disabled="fetching">Next: Your questions</button>
        <p v-else-if="notOpen" class="opens-note" data-allow-mismatch="text">Submissions open on {{ opensText }}</p>
        <button v-else class="btn btn-primary btn-lg" type="submit" :disabled="submitting">
          {{ submitting ? 'Submitting…' : 'Submit game' }}
        </button>
      </div>
      <p v-if="step === 0 && !notOpen" class="hint">You'll submit on the next step, after your contact email and the organiser's questions.</p>
      <p class="hint">No account needed. Submitting is free.</p>
    </form>
  </div>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 22px; }
h2 { font-size: 24px; }
h3 { font-size: 17px; margin: 0; }
.group { display: flex; flex-direction: column; gap: 18px; padding-top: 18px; border-top: 1px solid var(--line); }
.group > .hint { margin-top: -12px; }
.preview { display: flex; gap: 14px; align-items: center; background: var(--bg); border: 1px solid var(--line); border-radius: 12px; padding: 14px; }
.thumb { flex: none; width: 128px; }
.name { font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 18px; }
.hint { font-size: 13px; color: var(--muted); }
.hint.ok, .ok { color: var(--ok); }
.hint.bad { color: var(--bad); }
.tag { margin-left: 6px; font-size: 11px; font-weight: 600; letter-spacing: 0.03em; border-radius: 999px; padding: 2px 8px; vertical-align: 1px; }
.tag.ok { background: var(--ok-bg); color: var(--ok); }
.tag.missing { background: var(--chip); color: var(--muted); }
.choices { border: 0; padding: 0; margin: 0; gap: 8px; }
.choices legend { padding: 0; margin-bottom: 8px; font-size: 14px; font-weight: 500; }
.choice { display: flex; align-items: center; gap: 10px; cursor: pointer; font-weight: 400; }
.choice input { width: auto; margin: 0; }
.captcha { min-height: 78px; }
.preview.small { padding: 10px; }
.preview.small .thumb { width: 96px; }
.link { background: none; border: 0; padding: 0; font: inherit; font-size: 13px; color: var(--muted); text-decoration: underline; cursor: pointer; }
.nav { display: flex; gap: 10px; flex-wrap: wrap; }
button:disabled { opacity: 0.5; cursor: not-allowed; }
.preview-banner { margin: 0; padding: 12px 14px; border: 1px dashed var(--line); border-radius: 10px; color: var(--muted); font-size: 14px; }
.opens-banner { margin: 0; padding: 12px 14px; border: 1px solid var(--amber); border-radius: 10px; color: var(--amber); font-weight: 600; font-size: 14px; }
.opens-note { margin: 0; align-self: center; font-weight: 600; color: var(--amber); }
</style>
