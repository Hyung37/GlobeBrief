-- AI 번역 본문(기사의 2차적 저작물)을 저장하지 않는다. 번역은 제목만 (lib/news/display.ts withoutTranslatedText).
-- ① 이미 저장된 번역 본문을 지우고 ② DB가 앞으로도 받지 않게 제약을 건다.
-- 적용 순서: 파이프라인 코드(main)를 먼저 push한 뒤 실행한다 — 이전 코드가 번역 본문을 넣으면 제약에 걸려 분석이 실패한다.
-- Checked by tests/unit/news-display.test.ts.
update public.article_localizations set translated_excerpt = null where translated_excerpt is not null;

update public.analysis_runs
set result_json = jsonb_set(
  result_json,
  '{translations}',
  (
    select coalesce(jsonb_agg(t || jsonb_build_object('text', null, 'scope', 'title') order by i), '[]'::jsonb)
    from jsonb_array_elements(result_json -> 'translations') with ordinality as x(t, i)
  )
)
where jsonb_typeof(result_json -> 'translations') = 'array'
  and jsonb_path_exists(result_json, '$.translations[*] ? (@.text != null)');

alter table public.article_localizations
  add constraint article_localizations_no_translated_excerpt check (translated_excerpt is null);
alter table public.analysis_runs
  add constraint analysis_runs_no_translated_text
  check (result_json is null or not jsonb_path_exists(result_json, '$.translations[*] ? (@.text != null)'));
