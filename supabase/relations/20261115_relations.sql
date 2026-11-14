-- Approved real-world relations for indirect matching (docs/관계자료.md).
-- Each row's source page was opened and its quoted sentence confirmed on 2026-11-15.
-- approved=true only after a person approved this list; synthetic=false (live data).
-- Re-running is safe: rows are upserted by id.
begin;
insert into public.entity_relations
  (id, from_entity_id, to_entity_id, relation_type, scope_json, evidence_url, evidence_text, verified_at, valid_from, valid_to, approved, synthetic)
values
  ('rel-samsung-elec-semiconductor', 'co-samsung-elec', 'ind-semiconductor', 'member_of_industry', '{"segments":["memory","logic"]}',
   'https://download.semiconductor.samsung.com/resources/others/samsung-factsheet-chips-122024-final.pdf',
   '삼성은 첨단 메모리와 첨단 로직 기술을 모두 이끄는 반도체 기업이다.', '2026-11-15', null, null, true, false),
  ('rel-sk-hynix-semiconductor', 'co-sk-hynix', 'ind-semiconductor', 'member_of_industry', '{"segments":["DRAM","NAND"]}',
   'https://www.skhynix.com/',
   'SK하이닉스는 DRAM·NAND 등 메모리 반도체를 만든다.', '2026-11-15', null, null, true, false),
  ('rel-nvidia-semiconductor', 'co-nvidia', 'ind-semiconductor', 'member_of_industry', '{"segments":["AI chips","GPU"]}',
   'https://www.nvidia.com/en-us/about-nvidia/',
   '엔비디아는 AI용 첨단 칩을 설계한다.', '2026-11-15', null, null, true, false),
  ('rel-sk-hynix-supplies-nvidia', 'co-sk-hynix', 'co-nvidia', 'supplies_to', '{"product":"next-generation AI memory","stage":"letters of intent"}',
   'https://investor.nvidia.com/news/press-release-details/2026/SK-Group-and-NVIDIA-Expand-Strategic-Partnership-Across-AI-Factories-and-Next-Generation-Memory/default.aspx',
   'SK하이닉스는 엔비디아와 장기 AI 메모리 파트너십(의향서)을 맺어 차세대 AI 메모리를 공급한다.', '2026-11-15', '2026-07-24', null, true, false),
  ('rel-hyundai-motor-auto', 'co-hyundai-motor', 'ind-auto', 'member_of_industry', '{}',
   'https://www.hmmausa.com/',
   '현대자동차 미국 앨라배마 공장은 투싼·싼타페 등 현대 차량을 조립한다.', '2026-11-15', null, null, true, false),
  ('rel-toyota-auto', 'co-toyota', 'ind-auto', 'member_of_industry', '{}',
   'https://global.toyota/en/company/profile/overview/',
   '도요타의 주요 사업은 자동차 생산·판매다.', '2026-11-15', null, null, true, false),
  ('rel-hyundai-motor-us-alabama', 'co-hyundai-motor', 'country-US', 'operates_facility', '{"region":"Alabama","site":"Montgomery","product":"vehicles"}',
   'https://www.hmmausa.com/?p=6409',
   '현대자동차는 미국 앨라배마주 몽고메리에서 자동차 공장(HMMA)을 운영한다(2005-05-20 개장).', '2026-11-15', '2005-05-20', null, true, false),
  ('rel-samsung-elec-us-austin', 'co-samsung-elec', 'country-US', 'operates_facility', '{"region":"Texas","site":"Austin","product":"semiconductors"}',
   'https://download.semiconductor.samsung.com/resources/others/samsung-factsheet-chips-122024-final.pdf',
   '삼성전자는 미국 텍사스주 오스틴에서 반도체 공장을 운영한다.', '2026-11-15', null, null, true, false),
  ('rel-toyota-us-kentucky', 'co-toyota', 'country-US', 'operates_facility', '{"region":"Kentucky","site":"Georgetown","product":"vehicles"}',
   'https://newkentuckyhome.ky.gov/Newsroom/NewsPage/20251120_TMMK_Hybrid',
   '도요타는 미국 켄터키주 조지타운에서 자동차 공장(TMMK)을 운영한다(1988년 가동).', '2026-11-15', null, null, true, false)
on conflict (id) do update set
  from_entity_id = excluded.from_entity_id, to_entity_id = excluded.to_entity_id, relation_type = excluded.relation_type,
  scope_json = excluded.scope_json, evidence_url = excluded.evidence_url, evidence_text = excluded.evidence_text,
  verified_at = excluded.verified_at, valid_from = excluded.valid_from, valid_to = excluded.valid_to,
  approved = excluded.approved, synthetic = excluded.synthetic;
commit;
