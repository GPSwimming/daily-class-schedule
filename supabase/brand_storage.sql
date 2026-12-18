-- Run once in the project SQL editor before enabling the company image uploader.
-- The bucket is private. All reads and writes are mediated by the admin gateway.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('swim-brand-private', 'swim-brand-private', false, 1048576,
  array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update set public = false, file_size_limit = 1048576,
  allowed_mime_types = excluded.allowed_mime_types;
