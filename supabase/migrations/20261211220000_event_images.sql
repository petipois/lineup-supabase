-- Organisers can add a cover image to their event. Files live in Supabase Storage,
-- in the public "event-images" bucket, under a folder named after the event id:
--   event-images/<event id>/<random>.<ext>

-- Path of the current image inside the bucket, or null for no image.
alter table public.lineup_events add column if not exists image_path text;

-- Public bucket: anyone can view the images by URL (they show on the public event page).
-- 4 MB cap (Netlify functions take about 6 MB per request) and image types only, enforced by Storage itself.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-images', 'event-images', true, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- No insert, update or delete policies on purpose: only the server writes here, with the
-- service role, after checking in code that the signed-in Clerk user owns the event.
-- The anon and authenticated roles can't upload, replace or remove files.
