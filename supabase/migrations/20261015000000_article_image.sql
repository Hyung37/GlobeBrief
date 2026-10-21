-- Thumbnail link supplied by the news provider (GDELT socialimage). Stored as a URL only;
-- display conditions per source must be checked (docs/DATA_SOURCES.md).
alter table public.articles add column if not exists image_url text
  check (image_url is null or image_url like 'https://%');
