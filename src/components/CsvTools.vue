<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';

// Organiser only: download submissions as a CSV, or bring a CSV in to add games collected
// elsewhere (and set decisions, emails, answers). The server checks the file first and shows
// what will change; nothing is saved until the organiser confirms.
// The import is only offered in the onboarding step right after an event is created: the
// dashboard opens it with openImport(). The toolbar shows Export CSV alone.
const props = defineProps<{ slug: string; total: number }>();
const emit = defineEmits<{ imported: [] }>();
defineExpose({ openImport });

type Change = { line: number; game: string; action: 'add' | 'update'; details: string[] };
type Report = { changes: Change[]; unchanged: number; errors: { line: number; message: string }[]; ignored: string[]; applied: boolean };

const MAX_BYTES = 1024 * 1024;

const dialog = ref<HTMLDialogElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const fileName = ref('');
const csv = ref('');
const report = ref<Report | null>(null);
const busy = ref(false);
const error = ref('');

const adds = computed(() => report.value?.changes.filter((c) => c.action === 'add').length ?? 0);
const updates = computed(() => report.value?.changes.filter((c) => c.action === 'update').length ?? 0);
const exportUrl = computed(() => '/api/export?slug=' + encodeURIComponent(props.slug));

function openImport() {
  reset();
  nextTick(() => dialog.value?.showModal());
}
function close() {
  dialog.value?.close();
}
function reset() {
  fileName.value = '';
  csv.value = '';
  report.value = null;
  error.value = '';
  if (input.value) input.value.value = '';
}

async function send(apply: boolean) {
  busy.value = true;
  error.value = '';
  try {
    const res = await fetch('/api/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: props.slug, csv: csv.value, apply }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Could not read that file.');
    report.value = json as Report;
    if (apply && report.value.changes.length) emit('imported');
  } catch (err) {
    error.value = (err as Error).message;
  } finally {
    busy.value = false;
  }
}

async function onPick(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  report.value = null;
  error.value = '';
  if (!file) return;
  if (file.size > MAX_BYTES) {
    error.value = 'CSV files can be up to 1 MB.';
    return;
  }
  fileName.value = file.name;
  csv.value = await file.text();
  await send(false); // Check only: shows what would change.
}

function onDialogClick(e: MouseEvent) {
  if (e.target === dialog.value && !busy.value) close();
}
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
</script>

<template>
  <div class="csv">
    <a class="btn btn-sm btn-ghost" :href="exportUrl" download :aria-disabled="!total" :class="{ off: !total }">Export CSV</a>

    <dialog ref="dialog" class="modal" aria-labelledby="csv-title" @click="onDialogClick">
      <div class="sheet">
        <header class="top">
          <h2 id="csv-title">Import submissions from CSV</h2>
          <button class="x" type="button" aria-label="Close" :disabled="busy" @click="close">✕</button>
        </header>

        <div class="body">
          <template v-if="!report?.applied">
            <p class="muted small">
              Add games you collected somewhere else, such as an old Google Form or a spreadsheet. Each row needs a
              <b>Steam app ID</b> and a <b>Contact email</b>. For the right column headings,
              <a :href="exportUrl" download>download a CSV</a> of your event first and fill it in.
            </p>
            <ul class="muted small rules">
              <li>Rows match your games by <b>Submission ID</b>, or by <b>Steam app ID</b>.</li>
              <li>A row with a new Steam app ID and a <b>Contact email</b> adds that game. Its details come from Steam. Up to 50 new games per import.</li>
              <li><b>Status</b> can be pending, accepted or rejected. Question columns use your question wording as the heading. Separate checkbox answers with semicolons.</li>
              <li>Nothing is saved until you confirm. Games missing from the file are left alone.</li>
            </ul>

            <label class="pick" :class="{ disabled: busy }">
              <input ref="input" type="file" accept=".csv,text/csv" :disabled="busy" @change="onPick" />
              <span class="btn btn-sm btn-muted">{{ fileName ? 'Choose another file' : 'Choose a CSV file' }}</span>
              <span v-if="fileName" class="small name">{{ fileName }}</span>
            </label>
          </template>

          <p v-if="busy" class="muted small" role="status">{{ report ? 'Saving…' : 'Checking the file…' }}</p>
          <p v-if="error" class="err small" role="alert">{{ error }}</p>

          <section v-if="report && !busy" class="report" aria-live="polite">
            <p class="summary">
              <template v-if="report.applied">Done. </template>
              <template v-if="report.changes.length">
                {{ report.applied ? '' : 'Ready to ' }}{{ [adds && `${report.applied ? 'added' : 'add'} ${plural(adds, 'new game')}`, updates && `${report.applied ? 'updated' : 'update'} ${plural(updates, 'game')}`].filter(Boolean).join(' and ') }}.
              </template>
              <template v-else-if="!report.errors.length">Nothing to change: the file matches your submissions.</template>
              <span v-if="report.unchanged" class="muted"> {{ plural(report.unchanged, 'row') }} already up to date.</span>
            </p>

            <ul v-if="report.changes.length" class="changes">
              <li v-for="c in report.changes" :key="c.line">
                <span class="tag" :class="c.action">{{ c.action === 'add' ? 'New' : 'Update' }}</span>
                <div>
                  <div class="game">{{ c.game }}</div>
                  <div v-for="d in c.details" :key="d" class="muted small detail">{{ d }}</div>
                </div>
              </li>
            </ul>

            <div v-if="report.errors.length" class="problems">
              <h3 class="small">{{ report.applied ? 'Not imported' : 'These rows will be skipped' }}</h3>
              <ul>
                <li v-for="e in report.errors" :key="e.line + e.message" class="small">
                  <span v-if="e.line" class="muted">Row {{ e.line }}: </span>{{ e.message }}
                </li>
              </ul>
            </div>

            <p v-if="report.ignored.length && !report.applied" class="muted small">
              Columns left out (no matching question): {{ report.ignored.join(', ') }}
            </p>
          </section>
        </div>

        <footer class="actions">
          <template v-if="report?.applied">
            <button class="btn btn-sm btn-ghost" type="button" @click="reset">Import another file</button>
            <button class="btn btn-sm btn-primary" type="button" @click="close">Done</button>
          </template>
          <template v-else>
            <button class="btn btn-sm btn-ghost" type="button" :disabled="busy" @click="close">Cancel</button>
            <button class="btn btn-sm btn-primary" type="button" :disabled="busy || !report?.changes.length" @click="send(true)">
              {{ report?.changes.length ? `Import ${plural(report.changes.length, 'change')}` : 'Import' }}
            </button>
          </template>
        </footer>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.csv { display: flex; gap: 8px; flex-wrap: wrap; }
.off { opacity: 0.45; pointer-events: none; }
.modal { width: min(620px, calc(100vw - 32px)); max-height: calc(100vh - 48px); padding: 0; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); color: var(--text); overflow: hidden; }
.modal::backdrop { background: rgba(5, 6, 9, 0.72); backdrop-filter: blur(3px); }
.sheet { display: flex; flex-direction: column; max-height: calc(100vh - 48px); }
.top { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 18px 24px; border-bottom: 1px solid var(--line); }
h2 { font-size: 20px; margin: 0; }
.x { width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--line); background: transparent; color: var(--text); cursor: pointer; }
.body { overflow-y: auto; padding: 18px 24px; display: flex; flex-direction: column; gap: 14px; }
.small { font-size: 14px; }
p { margin: 0; }
a { color: var(--amber); }
.rules { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; }
.pick { display: flex; align-items: center; gap: 12px; cursor: pointer; }
.pick input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.pick:focus-within .btn { outline: 2px solid var(--amber); outline-offset: 1px; }
.pick.disabled { opacity: 0.5; pointer-events: none; }
.name { overflow-wrap: anywhere; }
.err { color: var(--bad); }
.report { display: flex; flex-direction: column; gap: 12px; }
.summary { font-weight: 600; }
.changes, .problems ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.changes li { display: flex; gap: 10px; align-items: flex-start; background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; }
.tag { flex: none; font-size: 11px; font-weight: 700; border-radius: 999px; padding: 2px 8px; margin-top: 2px; }
.tag.add { background: var(--ok-bg); color: var(--ok); }
.tag.update { background: var(--chip); color: var(--amber); }
.game { font-weight: 600; }
.detail { overflow-wrap: anywhere; }
.problems { border: 1px solid var(--bad-line); background: var(--bad-bg); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
.problems h3 { margin: 0; color: var(--bad); }
.actions { flex: none; display: flex; justify-content: flex-end; gap: 8px; padding: 14px 24px; border-top: 1px solid var(--line); }
button:disabled { opacity: 0.45; cursor: default; }
</style>
