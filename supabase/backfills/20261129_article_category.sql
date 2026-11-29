-- 2026-11-29: 이미 수집된 국제 뉴스 기사의 분야를 '미지정'에서 '국제·정치'(politics)로 다시 정한다.
-- 분야는 RSS 피드로만 정해진다(lib/providers/news/rss.ts DEFAULT_FEEDS). 아래 4곳 언론사에서 분야가 비어 있는 기사는
-- 모두 국제 뉴스 피드(연합뉴스 international, 한국경제 international, 매일경제 30300018, CNBC International)에서 왔다 —
-- 같은 언론사의 다른 피드는 경제(economy)로 들어오고, GDELT 기사는 늘 분야가 있다.
-- 앞으로 들어오는 기사는 바뀐 피드 설정으로 처음부터 politics가 된다. 다시 실행해도 결과가 같다.
update public.articles
   set category = 'politics', updated_at = now()
 where category is null
   and source in ('yna.co.kr', 'hankyung.com', 'mk.co.kr', 'cnbc.com');
