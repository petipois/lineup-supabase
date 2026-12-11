<script setup lang="ts">
import { ref } from 'vue';

// Organiser only: add, replace or remove the event's cover image.
const props = defineProps<{ slug: string; initialUrl: string | null }>();

const url = ref(props.initialUrl);
const busy = ref(false);
const error = ref('');
const input = ref<HTMLInputElement | null>(null);

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_WIDTH = 1600;

/** Big photos are shrunk in the browser so uploads stay quick and under the size cap. GIFs keep their animation. */
async function shrink(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp || (bmp.width <= MAX_WIDTH && file.size <= 1024 * 1024)) return file;
  const scale = Math.min(1, MAX_WIDTH / bmp.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.86));
  return blob && blob.type === 'image/webp' ? blob : file;
}

async function onPick(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  error.value = '';
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
    error.value = 'Use a JPG, PNG, WebP or GIF image.';
    return;
  }
  busy.value = true;
  try {
    const blob = await shrink(file);
    if (blob.size > MAX_BYTES) throw new Error('Images can be up to 4 MB.');
    const form = new FormData();
    form.set('slug', props.slug);
    form.set('image', blob, blob === file ? file.name : 'cover.webp');
    const res = await fetch('/api/event-image', { method: 'POST', body: form });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Could not upload the image.');
    url.value = json.url;
  } catch (err) {
    error.value = (err as Error).message;
  } finally {
    busy.value = false;
    if (input.value) input.value.value = '';
  }
}

async function remove() {
  busy.value = true;
  error.value = '';
  const res = await fetch('/api/event-image', {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: props.slug }),
  }).catch(() => null);
  if (res?.ok) url.value = null;
  else error.value = 'Could not remove the image.';
  busy.value = false;
}
</script>

<template>
  <section class="card cover">
    <div class="preview" :class="{ empty: !url }">
      <img v-if="url" :src="url" alt="Event cover image" />
      <span v-else class="muted">No cover image yet</span>
    </div>
    <div class="side">
      <h2>Cover image</h2>
      <p class="muted small">Shown at the top of your event page and when the link is shared. A wide image (about 1600 × 600) works best. JPG, PNG, WebP or GIF.</p>
      <div class="row actions">
        <label class="btn btn-sm btn-muted" :class="{ disabled: busy }">
          {{ busy ? 'Uploading…' : url ? 'Replace image' : 'Upload image' }}
          <input ref="input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" :disabled="busy" @change="onPick" />
        </label>
        <button v-if="url" type="button" class="btn btn-sm btn-ghost" :disabled="busy" @click="remove">Remove</button>
      </div>
      <p v-if="error" class="err small" role="alert">{{ error }}</p>
    </div>
  </section>
</template>

<style scoped>
.cover { display: flex; flex-wrap: wrap; gap: 24px; align-items: center; padding: 20px; margin-bottom: 28px; }
.preview { flex: 1 1 320px; aspect-ratio: 8 / 3; border-radius: 12px; overflow: hidden; background: var(--capsule); display: flex; align-items: center; justify-content: center; }
.preview img { width: 100%; height: 100%; object-fit: cover; display: block; }
.preview.empty { border: 1px dashed var(--line); background: var(--bg); }
.side { flex: 1 1 260px; display: flex; flex-direction: column; gap: 10px; }
h2 { font-size: 20px; }
.small { font-size: 14px; }
.actions { gap: 10px; }
label.btn { position: relative; }
label.btn input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
label.btn.disabled { opacity: 0.6; pointer-events: none; }
.err { color: var(--bad); }
</style>
