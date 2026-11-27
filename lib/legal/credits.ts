// 자료 출처·오픈소스 고지 (/credits). 자료를 새로 쓰거나 패키지를 더하면 여기에도 적는다 —
// tests/unit/credits.test.ts가 package.json의 dependencies와 라이선스가 모두 적혀 있는지 확인한다.

const OPENSKY_CITATION =
  'Matthias Schäfer, Martin Strohmeier, Vincent Lenders, Ivan Martinovic, Matthias Wilhelm. "Bringing Up OpenSky: A Large-scale ADS-B Sensor Network for Research". IPSN 2014.';

/** UCDP 자료를 쓸 때 인용하라는 문헌 (UCDP/PRIO 설명서 v26.1, 내려받기 화면) */
const UCDP_CITATION =
  "Gleditsch, N.P., Wallensteen, P., Eriksson, M., Sollenberg, M., & Strand, H. (2002). Armed Conflict 1946–2001: A New Dataset. Journal of Peace Research 39(5): 615–637. · Davies, S., Pettersson, T., & Öberg, M. (2026). Organized violence 1989–2025, and violent political protests. Journal of Peace Research 63(4).";

/** 표시 언어별 문장 (한국어가 기준, 영어는 같은 뜻) */
export interface Text {
  ko: string;
  en: string;
}

export interface DataCredit {
  /** 제공처 이름. 한국어 이름이 섞인 항목은 `nameEn`에 영어 이름을 둔다 */
  name: string;
  nameEn?: string;
  url: string;
  use: Text;
  terms: Text;
}

export interface DataGroup {
  title: Text;
  items: DataCredit[];
}

export const DATA_CREDITS: DataGroup[] = [
  {
    title: { ko: "뉴스", en: "News" },
    items: [
      {
        name: "연합뉴스 · 한국경제 · 매일경제 · Yonhap News(영문) · The Korea Herald · BBC News · CNBC (RSS)",
        nameEn: "Yonhap News · The Korea Economic Daily · Maeil Business News · Yonhap News (English) · The Korea Herald · BBC News · CNBC (RSS)",
        url: "https://www.yna.co.kr",
        use: {
          ko: "기사 제목·원문 링크·발행 시각·피드 요약문(승인된 회원에게만 표시, 번역하지 않음)",
          en: "Article titles, original links, publish times and feed summaries (shown only to approved members, not translated)",
        },
        terms: {
          ko: "기사의 저작권은 각 언론사에 있습니다. 기사 전문은 원문 링크로 언론사 사이트에서 읽을 수 있습니다.",
          en: "Copyright in each article belongs to its publisher. Full articles can be read on the publisher's site via the original link.",
        },
      },
      {
        name: "The GDELT Project — DOC 2.0 API",
        url: "https://www.gdeltproject.org",
        use: { ko: "세계 기사 목록(제목·링크·언론사)", en: "Worldwide article lists (title, link, publisher)" },
        terms: { ko: "GDELT 이용 조건에 따라 출처를 표시합니다.", en: "Credited according to the GDELT terms of use." },
      },
    ],
  },
  {
    title: { ko: "AI 분석", en: "AI analysis" },
    items: [
      {
        name: "Anthropic Claude · Google Gemini",
        url: "https://www.anthropic.com",
        use: {
          ko: "기사 요약·번역·관련성 분석, 실험적 예측. 회원의 개인정보는 보내지 않습니다.",
          en: "Article summaries, translation, relevance analysis and experimental forecasts. No member personal data is sent.",
        },
        terms: {
          ko: "AI가 만든 결과는 화면에 'AI 요약'·'AI 번역' 등으로 표시합니다.",
          en: "AI-generated results are labeled on screen, e.g. 'AI summary' or 'AI translation'.",
        },
      },
    ],
  },
  {
    title: { ko: "시장", en: "Markets" },
    items: [
      {
        name: "한국거래소(KRX) Open API",
        nameEn: "Korea Exchange (KRX) Open API",
        url: "https://openapi.krx.co.kr",
        use: { ko: "코스피·코스닥 지수, 국내 종목 일별 시세", en: "KOSPI and KOSDAQ indices, daily prices of Korean stocks" },
        terms: { ko: "KRX Open API 이용 조건", en: "KRX Open API terms of use" },
      },
      {
        name: "Alpha Vantage",
        url: "https://www.alphavantage.co",
        use: { ko: "미국 ETF·종목 일별 시세, 원/달러 환율", en: "Daily prices of US ETFs and stocks, KRW/USD exchange rate" },
        terms: { ko: "Alpha Vantage 이용 조건", en: "Alpha Vantage terms of use" },
      },
      {
        name: "Nasdaq Trader 심볼 목록",
        nameEn: "Nasdaq Trader symbol directory",
        url: "https://www.nasdaqtrader.com",
        use: { ko: "미국 종목 검색 목록", en: "US stock search list" },
        terms: { ko: "공개 심볼 목록", en: "Public symbol directory" },
      },
    ],
  },
  {
    title: { ko: "지구본·지도", en: "Globe and maps" },
    items: [
      {
        name: "NASA Blue Marble Next Generation (2004)",
        url: "https://visibleearth.nasa.gov/collection/1484/blue-marble",
        use: { ko: "지구 사진", en: "Earth imagery" },
        terms: {
          ko: "Imagery by Reto Stöckli, NASA Earth Observatory. 공공 저작물(Public domain)",
          en: "Imagery by Reto Stöckli, NASA Earth Observatory. Public domain",
        },
      },
      {
        name: "Natural Earth",
        url: "https://www.naturalearthdata.com",
        use: { ko: "국경선(1:5천만, 1:1억 1천만)", en: "Country borders (1:50m, 1:110m)" },
        terms: { ko: "Public domain", en: "Public domain" },
      },
      {
        name: "world-atlas (Mike Bostock)",
        url: "https://github.com/topojson/world-atlas",
        use: { ko: "Natural Earth 국경 TopoJSON", en: "Natural Earth borders as TopoJSON" },
        terms: { ko: "ISC License", en: "ISC License" },
      },
      {
        name: "country-flag-icons",
        url: "https://gitlab.com/catamphetamine/country-flag-icons",
        use: { ko: "국기 그림", en: "Flag images" },
        terms: { ko: "MIT License", en: "MIT License" },
      },
    ],
  },
  {
    title: { ko: "지구본 레이어", en: "Globe layers" },
    items: [
      {
        name: "USGS Earthquake Hazards Program",
        url: "https://earthquake.usgs.gov",
        use: { ko: "지진 목록(규모 4.5 이상)과 ShakeMap 진도 범위", en: "Earthquake list (magnitude 4.5+) and ShakeMap intensity areas" },
        terms: {
          ko: "미국 정부 공공 자료(Public domain). 출처: U.S. Geological Survey",
          en: "US government public domain data. Source: U.S. Geological Survey",
        },
      },
      {
        name: "CelesTrak",
        url: "https://celestrak.org",
        use: { ko: "위성 궤도 자료(TLE)", en: "Satellite orbit data (TLE)" },
        terms: { ko: "CelesTrak 이용 조건에 따라 출처 표시", en: "Credited according to the CelesTrak terms of use" },
      },
      {
        name: "The OpenSky Network",
        url: "https://opensky-network.org",
        use: { ko: "비행기 실시간 위치(비영리 이용)", en: "Live aircraft positions (non-commercial use)" },
        terms: {
          ko: OPENSKY_CITATION,
          en: OPENSKY_CITATION,
        },
      },
      {
        name: "UCDP (Uppsala Conflict Data Program)",
        url: "https://ucdp.uu.se",
        use: {
          ko: "분쟁·폭력: UCDP Country-Year Dataset on Organized Violence(나라별 연간 사망자)와 UCDP GED 후보판(최근 사건 지점)",
          en: "Conflict & violence: UCDP Country-Year Dataset on Organized Violence (deaths per country and year) and UCDP GED Candidate (recent event sites)",
        },
        terms: { ko: `CC BY 4.0. ${UCDP_CITATION}`, en: `CC BY 4.0. ${UCDP_CITATION}` },
      },
    ],
  },
];

export interface OssCredit {
  name: string;
  license: string;
  url: string;
}

/** 웹 화면에 들어가는 오픈소스 패키지 (package.json dependencies) */
export const OSS_CREDITS: OssCredit[] = [
  { name: "next", license: "MIT", url: "https://nextjs.org" },
  { name: "react", license: "MIT", url: "https://react.dev" },
  { name: "react-dom", license: "MIT", url: "https://react.dev" },
  { name: "three", license: "MIT", url: "https://threejs.org" },
  { name: "react-globe.gl", license: "MIT", url: "https://github.com/vasturiano/react-globe.gl" },
  { name: "recharts", license: "MIT", url: "https://github.com/recharts/recharts" },
  { name: "satellite.js", license: "MIT", url: "https://github.com/shashwatak/satellite-js" },
  { name: "topojson-client", license: "ISC", url: "https://github.com/topojson/topojson-client" },
  { name: "world-atlas", license: "ISC", url: "https://github.com/topojson/world-atlas" },
  { name: "country-flag-icons", license: "MIT", url: "https://gitlab.com/catamphetamine/country-flag-icons" },
  { name: "pretendard", license: "OFL-1.1", url: "https://github.com/orioncactus/pretendard" },
  { name: "@supabase/supabase-js", license: "MIT", url: "https://github.com/supabase/supabase-js" },
  { name: "@supabase/ssr", license: "MIT", url: "https://github.com/supabase/ssr" },
  { name: "zod", license: "MIT", url: "https://zod.dev" },
  { name: "server-only", license: "MIT", url: "https://www.npmjs.com/package/server-only" },
];

/** AI 서비스(Python, services/ai/requirements.txt) */
export const PYTHON_OSS_CREDITS: OssCredit[] = [
  { name: "FastAPI", license: "MIT", url: "https://fastapi.tiangolo.com" },
  { name: "Uvicorn", license: "BSD-3-Clause", url: "https://www.uvicorn.org" },
  { name: "Pydantic", license: "MIT", url: "https://docs.pydantic.dev" },
  { name: "anthropic (Python SDK)", license: "MIT", url: "https://github.com/anthropics/anthropic-sdk-python" },
  { name: "google-genai", license: "Apache-2.0", url: "https://github.com/googleapis/python-genai" },
  { name: "HTTPX", license: "BSD-3-Clause", url: "https://www.python-httpx.org" },
  { name: "tzdata", license: "Apache-2.0", url: "https://github.com/python/tzdata" },
];
