<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { createClient } from '@supabase/supabase-js';
import Countdown from './Countdown.vue';
import CsvTools from './CsvTools.vue';
import EventSchedule from './EventSchedule.vue';
import { answerText, type QuestionType } from '../lib/questions';
import { FREE_PLAN_CSV_IMPORT, FREE_PLAN_EMAILS } from '../lib/plans';
import { devMailto } from '../lib/devMail';
import type { SteamMedia } from '../lib/steam';

type Status = 'pending' | 'accepted' | 'rejected';
type Field = { id: string; label: string; kind: QuestionType; required: boolean; steam: string | null; options?: string[] };
type Row = {
  id: string;
  game_name: string;
  developers: string | null;
  header_image: string | null;
  status: Status;
  steam_app_id: number;
  short_description: string | null;
  release_date: string | null;
  dev_email: string;
  answers: Record<string, string | string[]> | null;
  created_at: string;
};

const props = defineProps<{
  slug: string;
  eventId: string;
  title: string;
  closesAt: string | null;
  closed: boolean;
  fields: Field[];
  initial: Row[];
  supabaseUrl: string;
  anonKey: string;
  /** True right after the event is created: show the onboarding step with the CSV import. */
  welcome?: boolean;
  /** Most submissions this event takes: its own max, never above the free plan's 500. */
  cap: number;
  /** True when the cap is the free plan's, not a lower max the organiser set. */
  freeCap: boolean;
}>();

const used = computed(() => Math.min(100, (rows.value.length / props.cap) * 100));
const full = computed(() => rows.value.length >= props.cap);

/* ───── onboarding after creating the event ───── */

const showWelcome = ref(!!props.welcome);
const didImport = ref(false);
const csvTools = ref<InstanceType<typeof CsvTools> | null>(null);
onMounted(() => {
  // Drop ?welcome=1 so a reload doesn't show the onboarding step again.
  if (props.welcome) history.replaceState(null, '', location.pathname);
});
function onImported() {
  didImport.value = true;
  refetch();
}

/* ───── data, filters, live updates ───── */

const rows = ref<Row[]>([...props.initial]);
const filter = ref<'all' | Status>('all');
const busy = ref<string | null>(null);
const tabs = ['all', 'pending', 'accepted', 'rejected'] as const;

const count = (s: Status) => rows.value.filter((r) => r.status === s).length;
const shown = computed(() => (filter.value === 'all' ? rows.value : rows.value.filter((r) => r.status === filter.value)));

async function refetch() {
  const res = await fetch('/api/rows?slug=' + encodeURIComponent(props.slug));
  if (res.ok) rows.value = await res.json();
}

const supabase = createClient(props.supabaseUrl, props.anonKey);
const channel = supabase.channel('manage-' + props.eventId);
onMounted(() => {
  // New rows carry the private email and answers, so refetch them from the owner-only route.
  channel
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'lineup_submissions', filter: `event_id=eq.${props.eventId}` }, () => setTimeout(refetch, 600))
    .subscribe();
});
onBeforeUnmount(() => supabase.removeChannel(channel));

async function decide(r: Row, status: Status) {
  if (r.status === status) return;
  busy.value = r.id;
  const prev = r.status;
  r.status = status; // Optimistic: put it back if the server says no.
  const res = await fetch('/api/status', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: r.id, status }),
  }).catch(() => null);
  if (!res?.ok) r.status = prev;
  busy.value = null;
}

/* ───── email the developer (free plan) ───── */

// The free plan sends no emails, so Accept and Reject become "Email approval" and "Email rejection":
// each marks the game and opens the organiser's mail app with a pre-written message to the developer.
const mailMode = !FREE_PLAN_EMAILS;
function decideAndEmail(r: Row, status: 'accepted' | 'rejected') {
  if (mailMode) {
    const info = { to: r.dev_email, game: r.game_name, event: props.title, developer: r.developers || 'there', eventUrl: publicUrl.value };
    // Open the mail app first, while the click still counts as the user's action.
    // The wording comes from Email templates on this page (saved in this browser), else the defaults.
    location.href = devMailto(props.eventId, status === 'accepted' ? 'approve' : 'reject', info);
  }
  decide(r, status);
}

/* ───── share link ───── */

const publicUrl = ref(`/showcase/${props.slug}`);
const copied = ref(false);
onMounted(() => (publicUrl.value = `${location.origin}/showcase/${props.slug}`));
async function copyLink() {
  await navigator.clipboard.writeText(publicUrl.value);
  copied.value = true;
  setTimeout(() => (copied.value = false), 1600);
}

/* ───── detail popup ───── */

const dialog = ref<HTMLDialogElement | null>(null);
const openId = ref<string | null>(null);
// The order to step through, fixed when the popup opens, so deciding doesn't make games jump around.
const navIds = ref<string[]>([]);
const current = computed(() => rows.value.find((r) => r.id === openId.value) ?? null);
const pos = computed(() => navIds.value.indexOf(openId.value ?? ''));

function open(r: Row) {
  navIds.value = shown.value.map((x) => x.id);
  openId.value = r.id;
  nextTick(() => dialog.value?.showModal());
}
function close() {
  dialog.value?.close();
}
function step(by: number) {
  const i = pos.value + by;
  if (i >= 0 && i < navIds.value.length) openId.value = navIds.value[i];
}
function onDialogClick(e: MouseEvent) {
  if (e.target === dialog.value) close(); // Click on the backdrop.
}
// Trailer, screenshots and genres come from Steam when a game is opened, cached per game.
const mediaCache = new Map<number, SteamMedia | null>();
const media = ref<SteamMedia | null>(null);
const trailerFailed = ref(false);
const viewing = ref<string | null>(null);
watch(
  () => current.value?.steam_app_id,
  async (appId) => {
    viewing.value = null;
    trailerFailed.value = false;
    if (!appId) return (media.value = null);
    if (mediaCache.has(appId)) return (media.value = mediaCache.get(appId) ?? null);
    media.value = null;
    const res = await fetch('/api/steam-media?app=' + appId).catch(() => null);
    const data: SteamMedia | null = res?.ok ? await res.json().catch(() => null) : null;
    mediaCache.set(appId, data);
    if (current.value?.steam_app_id === appId) media.value = data;
  },
);
const showTrailer = computed(() => !!media.value?.trailer && !trailerFailed.value);
// Esc closes a full-size screenshot first, then the popup.
function onCancel(e: Event) {
  if (viewing.value) {
    e.preventDefault();
    viewing.value = null;
  }
}

function onKey(e: KeyboardEvent) {
  const r = current.value;
  if (!r || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target instanceof HTMLVideoElement && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return; // Let the player seek.
  const keys: Record<string, () => void> = {
    ArrowLeft: () => step(-1),
    ArrowRight: () => step(1),
    a: () => decideAndEmail(r, 'accepted'),
    r: () => decideAndEmail(r, 'rejected'),
    p: () => decide(r, 'pending'),
  };
  const run = keys[e.key];
  if (run) {
    e.preventDefault();
    run();
  }
}

// Checkbox answers are lists: show them comma separated.
const answerFor = (r: Row, f: Field) => answerText((r.answers ?? {})[f.id]);
const isUrl = (v: string) => /^https?:\/\/\S+$/i.test(v);
const submitted = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
</script>

<template>
  <div class="dash">
    <header class="head">
      <h1>{{ title }}</h1>
      <div class="share">
        <code>{{ publicUrl }}</code>
        <button class="btn btn-sm btn-ghost" type="button" @click="copyLink">{{ copied ? 'Copied' : 'Copy link' }}</button>
      </div>
      <div v-if="closed" class="pill closed"><span class="dot"></span>Submissions closed</div>
      <Countdown v-else-if="closesAt" :closes-at="closesAt" />
      <EventSchedule :slug="slug" :closes-at="closesAt" :closed="closed" />
    </header>

    <section v-if="showWelcome" class="card welcome" aria-labelledby="welcome-title">
      <div class="stack">
        <h2 id="welcome-title">{{ didImport ? 'Games imported' : 'Your event is live' }}</h2>
        <p class="muted">
          <template v-if="didImport">They're on your board below. You can import another file, or carry on.</template>
          <template v-else-if="FREE_PLAN_CSV_IMPORT">Already collected some games somewhere else? Bring them in from a CSV now. This is the only place the CSV import is offered, so do it before you continue.</template>
          <template v-else>Share your event link with developers and their games appear here. Collected games somewhere else? Importing them from a CSV comes with the paid plan.</template>
        </p>
      </div>
      <div v-if="FREE_PLAN_CSV_IMPORT" class="welcome-actions">
        <button class="btn btn-sm btn-primary" type="button" @click="csvTools?.openImport()">{{ didImport ? 'Import another file' : 'Import from CSV' }}</button>
        <button class="btn btn-sm btn-ghost" type="button" @click="showWelcome = false">{{ didImport ? 'Done' : 'Skip' }}</button>
      </div>
      <div v-else class="welcome-actions">
        <button class="btn btn-sm btn-primary" type="button" @click="copyLink">{{ copied ? 'Copied' : 'Copy event link' }}</button>
        <a class="btn btn-sm btn-ghost" href="/waitlist">Join the waitlist</a>
        <button class="btn btn-sm btn-ghost" type="button" @click="showWelcome = false">Got it</button>
      </div>
    </section>

    <div class="stats">
      <div class="card stat"><div class="n">{{ rows.length }}</div><div class="muted">Submissions</div></div>
      <div class="card stat"><div class="n">{{ count('pending') }}</div><div class="muted">Pending</div></div>
      <div class="card stat"><div class="n ok">{{ count('accepted') }}</div><div class="muted">Accepted</div></div>
      <div class="card stat"><div class="n bad">{{ count('rejected') }}</div><div class="muted">Rejected</div></div>
    </div>

    <section class="card limit" :class="{ full, near: !full && used >= 80 }" aria-labelledby="limit-title">
      <div class="limit-head">
        <h2 id="limit-title">{{ rows.length }} of {{ cap }} submissions</h2>
        <span class="muted small">{{ freeCap ? 'Free plan limit' : 'Your limit' }}</span>
      </div>
      <div class="bar" role="progressbar" :aria-valuenow="rows.length" aria-valuemin="0" :aria-valuemax="cap" aria-labelledby="limit-title">
        <span :style="{ width: used + '%' }"></span>
      </div>
      <p v-if="full" class="muted small">
        Your event is full. Developers now see a message instead of the form.
        <template v-if="freeCap">Need more? <a href="/waitlist">Join the waitlist</a> for the paid plan.</template>
      </p>
      <p v-else-if="used >= 80" class="muted small">{{ cap - rows.length }} spots left. The form closes itself when it's full.</p>
    </section>

    <div class="toolbar">
      <div class="tabs" role="tablist">
        <button v-for="t in tabs" :key="t" class="tab" :class="{ on: filter === t }" role="tab" :aria-selected="filter === t" @click="filter = t">
          {{ label(t) }}
        </button>
      </div>
      <CsvTools ref="csvTools" :slug="slug" :total="rows.length" @imported="onImported" />
    </div>

    <div v-if="shown.length" class="grid">
      <button v-for="r in shown" :key="r.id" type="button" class="tile" :class="r.status" :title="r.game_name" :aria-label="`${r.game_name}, ${r.status}. Open details`" @click="open(r)">
        <div class="capsule">
          <img v-if="r.header_image" :src="r.header_image" :alt="''" loading="lazy" />
          <span v-else class="noimg">{{ r.game_name }}</span>
        </div>
        <span class="badge" :class="r.status">{{ label(r.status) }}</span>
      </button>
    </div>
    <p v-else class="card empty muted">{{ rows.length ? 'Nothing in this list.' : 'No submissions yet. Share your event link to get started.' }}</p>

    <dialog ref="dialog" class="modal" aria-labelledby="sub-title" @click="onDialogClick" @close="openId = null" @cancel="onCancel" @keydown="onKey">
      <article v-if="current" class="sheet">
        <div class="hero">
          <video
            v-if="showTrailer"
            :key="media!.trailer!.src"
            controls
            playsinline
            preload="none"
            :poster="media!.trailer!.poster || current.header_image || undefined"
            :aria-label="`${current.game_name} trailer`"
            @error="trailerFailed = true"
          >
            <source :src="media!.trailer!.src" :type="media!.trailer!.type" @error="trailerFailed = true" />
          </video>
          <img v-else-if="current.header_image" :src="current.header_image" alt="" />
          <button class="x" type="button" aria-label="Close" @click="close">✕</button>
        </div>

        <div class="body">
          <div class="title-row">
            <div>
              <h2 id="sub-title">{{ current.game_name }}</h2>
              <p class="muted">
                {{ current.developers || 'Unknown developer' }}<template v-if="current.release_date"> · {{ current.release_date }}</template>
              </p>
            </div>
            <span class="badge big" :class="current.status">{{ label(current.status) }}</span>
          </div>

          <ul v-if="media?.genres.length" class="tags" aria-label="Genres on Steam">
            <li v-for="g in media.genres" :key="g">{{ g }}</li>
          </ul>

          <p v-if="current.short_description" class="desc">{{ current.short_description }}</p>

          <p v-if="media?.trailer && trailerFailed" class="small muted">
            This trailer doesn't play in your browser.
            <a :href="`https://store.steampowered.com/app/${current.steam_app_id}`" target="_blank" rel="noopener">Watch it on Steam ↗</a>
          </p>

          <div v-if="media?.screenshots.length" class="shots" aria-label="Screenshots">
            <button v-for="(s, i) in media.screenshots" :key="s.full" type="button" class="shot" :aria-label="`Screenshot ${i + 1}, open full size`" @click="viewing = s.full">
              <img :src="s.thumb" alt="" loading="lazy" />
            </button>
          </div>

          <dl class="facts">
            <div>
              <dt>Contact</dt>
              <dd><a :href="`mailto:${current.dev_email}`">{{ current.dev_email }}</a></dd>
            </div>
            <div>
              <dt>Steam</dt>
              <dd><a :href="`https://store.steampowered.com/app/${current.steam_app_id}`" target="_blank" rel="noopener">App {{ current.steam_app_id }} ↗</a></dd>
            </div>
            <div>
              <dt>Submitted</dt>
              <dd>{{ submitted(current.created_at) }}</dd>
            </div>
          </dl>

          <section v-if="fields.length" class="answers">
            <h3>Answers</h3>
            <div v-for="f in fields" :key="f.id" class="qa">
              <div class="q">
                {{ f.label }}
                <span v-if="f.steam" class="from">From Steam</span>
              </div>
              <div v-if="!answerFor(current, f)" class="a muted">No answer</div>
              <a v-else-if="isUrl(answerFor(current, f))" class="a" :href="answerFor(current, f)" target="_blank" rel="noopener">{{ answerFor(current, f) }} ↗</a>
              <div v-else class="a">{{ answerFor(current, f) }}</div>
            </div>
          </section>
        </div>

        <footer class="actions">
          <div class="nav">
            <button class="btn btn-sm btn-ghost" type="button" :disabled="pos <= 0" aria-label="Previous game" @click="step(-1)">←</button>
            <span class="muted small">{{ pos + 1 }} of {{ navIds.length }}</span>
            <button class="btn btn-sm btn-ghost" type="button" :disabled="pos >= navIds.length - 1" aria-label="Next game" @click="step(1)">→</button>
          </div>
          <div class="decide">
            <button v-if="current.status !== 'pending'" class="btn btn-sm btn-ghost" type="button" :disabled="busy === current.id" @click="decide(current, 'pending')">Back to pending</button>
            <template v-if="mailMode">
              <!-- Stay clickable after deciding, so the email can be opened again. -->
              <button class="btn btn-bad" type="button" :disabled="busy === current.id" title="Mark as rejected and open a kind rejection email in your mail app" @click="decideAndEmail(current, 'rejected')">Email rejection</button>
              <button class="btn btn-ok" type="button" :disabled="busy === current.id" title="Mark as accepted and open an approval email in your mail app" @click="decideAndEmail(current, 'accepted')">Email approval</button>
            </template>
            <template v-else>
              <button class="btn btn-bad" type="button" :disabled="busy === current.id || current.status === 'rejected'" @click="decide(current, 'rejected')">Reject</button>
              <button class="btn btn-ok" type="button" :disabled="busy === current.id || current.status === 'accepted'" @click="decide(current, 'accepted')">Accept</button>
            </template>
          </div>
        </footer>
        <p v-if="mailMode" class="keys muted">Keys: ← → to move, A email approval, R email rejection, P pending, Esc close. Emails open in your own mail app, to {{ current.dev_email }}.</p>
        <p v-else class="keys muted">Keys: ← → to move, A accept, R reject, P pending, Esc close</p>

        <button v-if="viewing" type="button" class="viewer" aria-label="Close screenshot" @click="viewing = null">
          <img :src="viewing" :alt="`${current.game_name} screenshot`" />
        </button>
      </article>
    </dialog>
  </div>
</template>

<style scoped>
.dash { display: flex; flex-direction: column; gap: 22px; min-width: 0; }
.head { display: flex; flex-direction: column; gap: 10px; }
h1 { font-size: 36px; }
.share { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
code { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; font-size: 13px; word-break: break-all; }
.closed { align-self: flex-start; color: var(--bad); }

.welcome { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px 24px; border-style: dashed; border-color: var(--amber); }
.welcome .stack { gap: 6px; flex: 1 1 360px; }
.welcome h2 { font-size: 20px; margin: 0; }
.welcome p { margin: 0; }
.welcome-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 14px; }
.stat { padding: 16px; }
.n { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 34px; line-height: 1.1; }
.n.ok { color: var(--ok); }
.n.bad { color: var(--bad); }

.limit { display: flex; flex-direction: column; gap: 10px; padding: 18px 20px; }
.limit-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 6px 16px; }
.limit h2 { font-size: 18px; margin: 0; }
.limit p { margin: 0; }
.limit a { color: var(--amber); }
.limit .bar { height: 8px; border-radius: 999px; background: var(--chip); overflow: hidden; }
.limit .bar span { display: block; height: 100%; background: var(--ok); border-radius: inherit; transition: width 0.4s ease; }
.limit.near .bar span { background: var(--amber); }
.limit.full .bar span { background: var(--bad); }

.toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
.tabs { display: flex; flex-wrap: wrap; gap: 8px; }
.tab { background: transparent; color: var(--muted); border: 1px solid var(--line); border-radius: 999px; padding: 6px 14px; font: inherit; cursor: pointer; }
.tab.on { color: var(--on-amber); background: var(--amber); border-color: var(--amber); }

/* ── capsule grid ── */
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 16px; }
.tile { position: relative; display: block; padding: 0; background: none; border: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.tile .capsule { width: 100%; border: 1px solid var(--line); transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease; }
.tile:hover .capsule, .tile:focus-visible .capsule { transform: translateY(-3px); border-color: var(--amber); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35); }
.tile:focus-visible { outline: none; }
.tile.rejected .capsule img { filter: grayscale(0.85) brightness(0.7); }
.tile.accepted .capsule { border-color: var(--ok-line); }
.noimg { display: flex; height: 100%; align-items: center; justify-content: center; padding: 12px; text-align: center; font-weight: 600; }
.badge { position: absolute; top: 8px; right: 8px; font-size: 11px; font-weight: 700; letter-spacing: 0.03em; border-radius: 999px; padding: 3px 9px; background: rgba(15, 17, 21, 0.85); color: var(--muted); backdrop-filter: blur(4px); }
.badge.accepted { background: var(--ok-bg); color: var(--ok); }
.badge.rejected { background: var(--bad-bg); color: var(--bad); }
.badge.big { position: static; font-size: 12px; padding: 5px 12px; flex: none; }
.empty { text-align: center; padding: 40px 20px; margin: 0; }

/* ── popup ── */
.modal { width: min(640px, calc(100vw - 32px)); max-height: calc(100vh - 48px); padding: 0; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); color: var(--text); overflow: hidden; }
.modal::backdrop { background: rgba(5, 6, 9, 0.72); backdrop-filter: blur(3px); }
.modal[open] { animation: pop 0.18s ease-out; }
@keyframes pop { from { opacity: 0; transform: translateY(8px) scale(0.98); } }
.sheet { position: relative; display: flex; flex-direction: column; max-height: calc(100vh - 48px); }
.hero { position: relative; flex: none; aspect-ratio: 460 / 215; background: var(--capsule); }
.hero img { width: 100%; height: 100%; object-fit: cover; display: block; }
.hero video { width: 100%; height: 100%; object-fit: contain; display: block; background: #000; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin: -6px 0 0; padding: 0; list-style: none; }
.tags li { font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: var(--bg); border: 1px solid var(--line); }
.shots { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; scroll-snap-type: x mandatory; }
.shot { flex: none; width: 168px; aspect-ratio: 16 / 9; padding: 0; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: var(--capsule); cursor: zoom-in; scroll-snap-align: start; }
.shot img { width: 100%; height: 100%; object-fit: cover; display: block; }
.shot:hover, .shot:focus-visible { border-color: var(--amber); }
.viewer { position: absolute; inset: 0; z-index: 5; display: grid; place-items: center; padding: 16px; border: 0; background: rgba(5, 6, 9, 0.92); cursor: zoom-out; }
.viewer img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 8px; }
.x { position: absolute; top: 12px; right: 12px; width: 34px; height: 34px; border-radius: 50%; border: 0; background: rgba(15, 17, 21, 0.8); color: var(--text); font-size: 15px; cursor: pointer; }
.body { overflow-y: auto; padding: 22px 24px; display: flex; flex-direction: column; gap: 18px; }
.title-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
h2 { font-size: 26px; margin: 0 0 4px; }
.title-row p { margin: 0; }
.desc { margin: 0; line-height: 1.55; }
.facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 0; }
.facts div { background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; min-width: 0; }
dt { font-size: 12px; color: var(--muted); margin-bottom: 2px; }
dd { margin: 0; font-size: 14px; overflow-wrap: anywhere; }
a { color: var(--amber); }
.answers { display: flex; flex-direction: column; gap: 14px; }
h3 { font-size: 16px; margin: 0; }
.qa { border-left: 2px solid var(--line); padding-left: 12px; }
.q { font-size: 13px; color: var(--muted); margin-bottom: 4px; }
.from { margin-left: 6px; font-size: 10px; font-weight: 700; border-radius: 999px; padding: 2px 7px; background: var(--ok-bg); color: var(--ok); }
.a { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; display: block; }
.actions { flex: none; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 14px 24px; border-top: 1px solid var(--line); }
.nav, .decide { display: flex; align-items: center; gap: 8px; }
.small { font-size: 13px; }
.keys { flex: none; margin: 0; padding: 0 24px 12px; font-size: 12px; }
button:disabled { opacity: 0.45; cursor: default; }
@media (max-width: 560px) { .keys { display: none; } .decide { width: 100%; } .decide .btn { flex: 1; } }
</style>
