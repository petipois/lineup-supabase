<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { DEFAULT_TEMPLATES, PLACEHOLDERS, loadTemplates, saveTemplates, type Kind, type Templates } from '../lib/devMail';

// Free plan: the wording the Email approval and Email rejection buttons open in the organiser's mail app.
// Kept in this browser (localStorage), per event, so there is nothing to store on the server.
const props = defineProps<{ eventId: string }>();

const clone = (t: Templates): Templates => JSON.parse(JSON.stringify(t));
const t = reactive<Templates>(clone(DEFAULT_TEMPLATES));
onMounted(() => Object.assign(t, loadTemplates(props.eventId)));

const note = ref<{ ok: boolean; text: string } | null>(null);
const cards: { kind: Kind; title: string }[] = [
  { kind: 'approve', title: 'Approval' },
  { kind: 'reject', title: 'Rejection' },
];

function save() {
  note.value = saveTemplates(props.eventId, clone(t))
    ? { ok: true, text: 'Saved in this browser.' }
    : { ok: false, text: "This browser won't save them. Check it isn't in private mode." };
}
function reset(kind: Kind) {
  t[kind] = { ...DEFAULT_TEMPLATES[kind] };
  note.value = null;
}
const isDefault = (kind: Kind) => t[kind].subject === DEFAULT_TEMPLATES[kind].subject && t[kind].body === DEFAULT_TEMPLATES[kind].body;
</script>

<template>
  <section class="card tpl" aria-labelledby="tpl-title">
    <div class="intro">
      <h2 id="tpl-title">Email templates</h2>
      <p class="muted">
        The Email approval and Email rejection buttons open your mail app with these messages, ready to send.
        You can still change each one before it goes. Templates are saved in this browser, for this event.
      </p>
    </div>

    <form class="grid" @submit.prevent="save">
      <fieldset v-for="c in cards" :key="c.kind" class="one">
        <legend>
          {{ c.title }}
          <button v-if="!isDefault(c.kind)" type="button" class="link" @click="reset(c.kind)">Reset to default</button>
        </legend>
        <div class="field">
          <label :for="`tpl-${c.kind}-subject`">Subject</label>
          <input :id="`tpl-${c.kind}-subject`" v-model="t[c.kind].subject" type="text" maxlength="200" />
        </div>
        <div class="field">
          <label :for="`tpl-${c.kind}-body`">Message</label>
          <textarea :id="`tpl-${c.kind}-body`" v-model="t[c.kind].body" rows="10" maxlength="4000"></textarea>
        </div>
      </fieldset>

      <p class="hint tags">
        Placeholders:
        <span v-for="p in PLACEHOLDERS" :key="p.tag"><code>{{ p.tag }}</code> {{ p.label }}</span>
      </p>

      <div class="actions">
        <button class="btn btn-primary btn-sm" type="submit">Save</button>
        <p v-if="note" class="note" :class="{ bad: !note.ok }" role="status">{{ note.text }}</p>
      </div>
    </form>
  </section>
</template>

<style scoped>
.tpl { display: flex; flex-direction: column; gap: 20px; margin-top: 28px; }
.intro { display: flex; flex-direction: column; gap: 6px; }
h2 { font-size: 22px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px 28px; align-items: start; }
.one { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 14px; min-width: 0; }
legend { font-weight: 700; font-size: 16px; padding: 0; margin-bottom: 4px; display: flex; gap: 12px; align-items: baseline; width: 100%; }
.link { background: none; border: 0; padding: 0; font: inherit; font-size: 13px; font-weight: 400; color: var(--amber); cursor: pointer; margin-left: auto; }
textarea { resize: vertical; font: inherit; line-height: 1.5; }
.tags { grid-column: 1 / -1; font-size: 13px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 0; }
.actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.note { margin: 0; color: var(--ok); font-size: 14px; }
.note.bad { color: var(--bad); }
</style>
