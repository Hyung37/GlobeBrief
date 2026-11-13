-- When the news source itself first saw the article (GDELT seendate). GDELT gives no publication
-- time, so without this the conservative late-ingest rule held every GDELT notification
-- (lib/pipeline/delivery.ts, 11/14: 61 of 67 feed matches). Used only to bound freshness for
-- notifications; never shown as the publication time. Readable like the other article columns.
alter table public.articles add column if not exists source_seen_at timestamptz;
