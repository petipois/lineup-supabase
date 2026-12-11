<script setup lang="ts">
/* Step indicator for the organiser's event builder and the developer's submission form.
   Finished steps are buttons, so people can go back; later steps can't be skipped to. */
defineProps<{ steps: string[]; current: number }>();
const emit = defineEmits<{ go: [index: number] }>();
</script>

<template>
  <ol class="steps" aria-label="Steps">
    <li v-for="(name, i) in steps" :key="name" :class="{ now: i === current, done: i < current }" :aria-current="i === current ? 'step' : undefined">
      <button v-if="i < current" type="button" @click="emit('go', i)">
        <span class="num" aria-hidden="true">✓</span><span>{{ name }}</span>
      </button>
      <span v-else class="label"><span class="num" aria-hidden="true">{{ i + 1 }}</span><span>{{ name }}</span></span>
    </li>
  </ol>
</template>

<style scoped>
.steps { list-style: none; margin: 0; padding: 0; display: flex; gap: 8px; flex-wrap: wrap; counter-reset: none; }
li { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 14px; font-weight: 500; }
li + li::before { content: ''; width: 24px; height: 1px; background: var(--line); }
button, .label { display: inline-flex; align-items: center; gap: 8px; background: none; border: 0; padding: 0; font: inherit; color: inherit; }
button { cursor: pointer; }
button:hover span:last-child { text-decoration: underline; }
.num { width: 24px; height: 24px; border-radius: 50%; border: 1px solid var(--line); display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; flex: none; }
.now { color: var(--text); }
.now .num { background: var(--amber); border-color: var(--amber); color: var(--on-amber); }
.done { color: var(--ok); }
.done .num { background: var(--ok-bg); border-color: var(--ok-line); color: var(--ok); }
</style>
