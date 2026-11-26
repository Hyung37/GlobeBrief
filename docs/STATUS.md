# STATUS — 2026-11-26

## 2026-11-26 로그인 3회 잠금 · 관리자 비밀번호 재설정 · 설정에서 비밀번호 변경

| 항목 | 내용 |
| --- | --- |
| **결정** | 학교 이메일은 관리자 확인용(인증 안 함), 가입 오류 문구 통일 안 함, 로그인 3번 틀리면 잠금 → 관리자에게 문의해 비밀번호 재설정, 설정에서 비밀번호 변경 |
| **코드** | 규칙 `lib/auth/member.ts`(`LOGIN_MAX_FAILURES`·`loginLockOf`·`withLoginFailure`·`withLoginReset`·`canAdminResetPassword`, `parseAdminAction`에 `reset_password`), `rules.ts` `validateChangePassword`. 로그인 API: 아이디로 계정 찾기(`findLoginAccount`, profiles.username → 계정 → 이메일 일치 확인) → 잠겼으면 비밀번호 확인 없이 403 `ACCOUNT_LOCKED` → 틀리면(400만) 횟수 기록·3번째에 잠금 → 성공하면 기록 삭제. 관리자 API `reset_password`(새 비밀번호 + 잠금 해제, 자기 계정 불가). `/api/auth/change-password`(세션 계정만, 현재 비밀번호 확인 후 변경). 화면: 로그인 잠김 안내·경고 문구, 관리자 "잠김" 표시·재설정 칸, 설정 "비밀번호 변경" 카드. 처리방침 자동 생성 항목에 로그인 실패 기록 추가 |
| **검사** | 테스트 먼저 `login-lock.test.ts` 7개(잠금 규칙·다른 app_metadata 보존·재설정 요청·자기 계정·변경 검증). 단위 366개, `tsc`·eslint 0, e2e 58개(시연 모드에서 change-password도 DEMO_MODE로 거절). **실제 계정으로 잠금→재설정→변경은 운영 Supabase가 필요해 확인 안 함** |

## 2026-11-26 냉정한 점검 결과 반영 (배포 전 수정)

| 항목 | 내용 |
| --- | --- |
| **점검** | 서버 보안·정확성은 별도 검토자가 독립적으로 보고, 주요 항목은 코드로 다시 확인. 빌드 결과물·의존성 취약점(0건) 직접 확인 |
| **2 미국 시세가 Vercel에서 깨짐** | `us.mjs`가 실행 중 `data/`에 파일을 써서(Vercel은 읽기 전용) 호출 후 오류·한도만 소모. → 쓸 수 있는 폴더(`QUOTES_DATA_DIR` > Vercel `/tmp/globebrief` > 로컬 `data/`), 쓰기·읽기 실패는 무시하고 받은 시세는 돌려줌, 그날 거래일까지 다 들어온 시세는 공유 캐시(종목·거래일별)로 여러 서버가 나눠 씀(`setDailyFetcher`). Vercel에서는 서버별 호출 수 표시를 숨김 |
| **3 `.env.local`이 서버 함수에 포함** | 쓰지 않던 `loadEnv()`(실행 중 `.env.local` 읽기)가 krx.mjs에 있어 빌드가 프로젝트 전체를 함수 묶음에 넣음(681파일, `.env.local` 포함). → 삭제. 시세 함수 121파일, `.env.local` 없음 확인 |
| **5 관리자 판단이 이메일에 걸림** | 사용자가 로그인 이메일을 바꿔 관리자 아이디를 흉내 낼 수 있었음. → `ADMIN_USERNAMES` 폐기, `ADMIN_USER_IDS`(계정 고유 ID). ID 찾기 `npm run admin:user-id -- <아이디>` (`scripts/find-user-id.ts`). 테스트 먼저(`member.test.ts`: ID 형식만, 아이디로는 관리자 아님) |
| **7 서버 메모리 캐시** | 서버마다 따로라 "모두가 나눠 쓴다"가 거짓이었음(OpenSky 크레딧 초과 위험). → `shared()`(Next `unstable_cache`, 모든 서버·배포 공용, 성공만 저장) + 기존 메모리 캐시(동시 요청 묶기·실패 대기). 지진·위성·비행기·분쟁(전쟁/최근 사건 따로) 적용 |
| **4 가입 남용** | IP별 15분 5번(서버 메모리) + 전체 1시간 30건·승인 대기 200개(계정 목록 기준, 모든 서버 공통) → 429 `TOO_MANY_SIGNUPS`. 테스트 먼저(`rate-limit.test.ts` 7개) |
| **검사** | 단위 359개(새: rate-limit 7, shared-cache 2, member 관리자 3), `tsc`·eslint 0 오류, e2e 58개, 빌드 통과 |
| **남은 것 (사용자·담당자)** | SQL 3개 실행(회원 잠금 — 공개 전 필수), Supabase 자체 가입 끄기, `ADMIN_USER_IDS` 설정, 미리보기 배포. 학교 메일 인증·오류 문구 통일(가입 여부 노출)·로그인 횟수 제한은 미결 |

## 2026-11-26 분쟁 지역 레이어 (재미 요소 2단계 일부, UCDP)

| 항목 | 내용 |
| --- | --- |
| **결정** | 분쟁 지역 먼저(관광 통계는 다음). "전쟁" 기준은 UCDP 그대로: UCDP/PRIO Armed Conflict Dataset `intensity_level` 2 = 한 해 전투 사망 1,000명 이상(국가가 당사자인 분쟁). 서비스가 나라를 고르지 않는다 |
| **자료 확인** | UCDP API 문서(ucdpapi.pcr.uu.se, 머리글 `x-ucdp-access-token`, 하루 5,000회, 판 번호 필수, 쪽 나눔 `Result`/`TotalPages`)와 설명서 v26.1(변수 이름·`gwno_loc` 쉼표 구분·Gleditsch–Ward 나라표 부록 1·1946–2025)을 직접 읽고 맞춤. 라이선스 CC BY 4.0 + 인용 문헌 |
| **코드** | `lib/layers/conflicts.ts`(GW→ISO 나라표, 전쟁 고르기, GED 후보판 사건 거르기, 1° 칸 묶기) · `conflicts-service.ts`(서버 전용 토큰, 연간+후보판 모든 쪽, 12시간 캐시, 최근 사건만 실패하면 나라 칠하기는 보여 주고 실패 표시, 토큰 없으면 `CONFLICTS_NOT_CONFIGURED`) · `/api/layers/conflicts`(회원 전용, 개인 응답) · 지구본: 전쟁 나라 빨간 반투명 + 나라 말풍선에 분쟁 이름(UCDP 원문), 최근 90일 전투 지점 주황 점(크기 = 사망자 로그), 누르면 정보 카드 · 레이어 패널·단축키 `C`·상태 칸(판·연도·기간·기준 문구) · 비회원 둘러보기에는 없음 |
| **문서** | `.env.example`(UCDP_ACCESS_TOKEN·판 번호), RUNBOOK 5-2(토큰·판 번호 갱신·호출 수), 출처 화면(UCDP CC BY 4.0·인용), 처리방침 위탁·제공처 목록에 UCDP |
| **검사** | 테스트 먼저: `conflicts.test.ts` 14개(나라표·판 번호→연도·전쟁만·숫자 글자·모르는 나라 번호 알림·모양 오류·사건 거르기·묶기), `conflicts-service.test.ts` 6개(토큰 없음·오프라인이면 안 부름·모든 쪽·겹친 사건 한 번·토큰은 머리글로만·일부 실패·토큰 거절·모양 오류). 단위 349개, `tsc`·eslint 0 오류, e2e 58개(오프라인 실패 표시·C 단축키·회전 유지). 화면 모양은 API 응답만 가로챈 확인용 캡처로 봄(커밋 안 함). 휴대폰 레이어 시트 최대 높이 45%로(4개가 되어 가운데를 가림) |
| **미확인 (토큰 필요)** | 실제 UCDP 응답으로 동작 확인 안 함 — 문서·설명서에 맞춰 만들었고, 토큰을 받으면 `.env.local`에 넣고 둘러보기에서 확인. 최대 쪽 크기(1000)와 `StartDate` 필터 동작은 문서에 정확히 없어 화면 쪽에서도 날짜를 다시 거른다 |

## 2026-11-19 디자인·기능 피드백 반영 (3·4·5·6·7·8·10번)

| 번호 | 내용 |
| --- | --- |
| **3 조작 버튼 정리** | 왼쪽 세로 버튼을 보기(처음 위치·확대·축소) / 표시(이름표·레이어) / 회전 세 묶음으로 나누고 구분선. 이름표는 태그 아이콘, 레이어는 겹친 판 아이콘(`globeToolbar.tsx`). 자동 회전 켜기/끄기는 레이어 패널의 '설정' 체크박스로 옮겨 회전 버튼은 하나(⏸/▶) |
| **4 휴대폰 둘러보기** | 레이어 패널을 좁은 화면에서는 화면 아래 시트로(지구본 가운데를 가리지 않음). 나라 말풍선이 화면 가장자리에서 잘리면 안쪽으로 밀어 넣음(`labelVisibility`, 점은 제자리) |
| **5 터치로 멈춤** | 지구본을 한 손가락으로 10px 넘게 끌면 자동 회전 멈춤. 두 손가락 확대·축소·살짝 닿기는 아님(`useAutoRotate`) |
| **6 승인 대기 안내** | 가입 완료·승인 전 로그인 시 3단계 안내 카드(신청 완료 → 관리자 확인 중 → 승인 후 같은 아이디로 로그인, 메일 없음)와 문의처(`NEXT_PUBLIC_PRIVACY_CONTACT`, 없으면 수업 담당자). 승인 기간은 적지 않음. 아이디만으로 상태 조회는 두지 않음(다른 사람 가입 여부 노출 방지) |
| **7 단축키 안내** | `?` 키·⌨ 버튼(넓은 화면)으로 단축키 목록. Esc는 안내만 닫음. `+`/`−` 키로 확대·축소(회전 안 멈춤) |
| **8 시연 모드 헤더** | 시연 모드에서는 상단 로그인·회원가입 버튼을 숨김. 로그인·가입 화면은 '양식 미리보기'로 표시하고 흐리게(입력 확인은 그대로 해 볼 수 있음, 제출 불가) |
| **10 모두 읽음** | 알림 화면의 '모두 읽음'은 이미 있었음 → 상단 종을 누르면 '알림 보기 / 모두 읽음' 메뉴(알림 화면에 가지 않고 읽음 처리), 실패 시 안내 |
| **검사** | `tsc`·eslint 0 오류, 단위 329개, e2e 56개 통과(새: 터치 끌기/두 손가락, 단축키 안내·Esc·+/−, 종 메뉴, 시연 헤더, 휴대폰 패널 위치. 무거운 레이어 테스트는 `test.slow()`). 승인 대기 카드는 live 로그인이 필요해 e2e 미확인 |

## 2026-11-19 둘러보기 자동 회전 규칙 변경 · 단축키

| 항목 | 내용 |
| --- | --- |
| **요청** | 30초 무조작 후 다시 회전 제거. 들어가면 자동 회전, **지구본을 마우스 왼쪽 버튼으로 누를 때만** 멈춤(휠·키보드·버튼·레이어 고르기로는 안 멈춤). 자동 회전 켜기/끄기 유지. 스페이스바로 회전 조작, 단축키로 비행기·지진·위성 표시(단축키로는 회전 안 멈춤) |
| **코드** | `useAutoRotate(active)`: 30초 타이머 삭제, 지구본 그림 영역(`data-globe-surface`, BriefGlobe)에서 마우스 왼쪽 버튼 pointerdown일 때만 멈춤(터치 제외). `useGlobeShortcuts`: 스페이스바 = 회전 멈춤/시작, S·E·F = 위성·지진·비행기(글쇠 위치 `code`로 비교 → 한글 입력 상태에서도 동작). 글자 입력칸에서는 무시, 체크박스는 스페이스바 기본 동작 유지. 비회원 둘러보기는 S·E만(비행기는 회원 전용). 자동 회전 끄기는 바로 멈추고 다음에 들어가도 돌지 않음 |
| **화면** | 회전 버튼 설명에 "(스페이스바)", 레이어 패널 각 줄에 단축키 표시(`aria-keyshortcuts`), 넓은 화면 안내 띠에 단축키 안내 |
| **검사** | e2e 자동 회전 테스트 3개를 새 규칙으로 교체(휠·오른쪽 클릭·키보드·조작 버튼으로는 계속 회전, 왼쪽 클릭으로만 멈춤, 61초 뒤에도 다시 안 돎, 스페이스바 한 번에 한 번만 바뀜, S/E/F로 레이어 켜고 끄는 동안 계속 회전). `tsc`·eslint 0 오류, 단위 329개, e2e 48개 통과 |

## 2026-11-19 화면 전체 영어 전환 · 상단 언어 버튼 · 설정 계정 카드 분리

| 항목 | 내용 |
| --- | --- |
| **요청** | 설정의 언어를 바꾸면 메뉴·기능 문구까지 모두 그 언어로. 상단 국기·"한국어" 부분에서도 언어 변경. 설정의 로그아웃·회원 탈퇴를 각자 카드로(넓은 화면에서 좌우), 약관·정책 위 |
| **구조** | `lib/i18n.ts`: 문장마다 두 언어를 나란히 `t("관심", "Watchlist")`, `localeOf`, `errorText`(서버 오류는 한국어로 오므로 영어 화면에서는 오류 코드로 영어 문장). `AppProvider`가 `t`·`errorText`를 주고 `<html lang>`을 바꾸며, 고른 언어를 브라우저에도 기억(로그인 전에도 유지, 로그인하면 계정 설정 우선) → 개인정보 처리방침 1번 문구 수정 |
| **화면** | 지구본·레이어·둘러보기·국가 카드, 홈·상단 메뉴·검색·관심, 뉴스·기사·시장·종목·차트·피드·알림·브리핑, 로그인·가입(입력 검사 문구 포함)·설정·관리자·회원 탈퇴·공통 부품·출처 화면. 국가·지수 이름도 언어별(`countryName`, `quoteLabel`). 한국어 문장은 그대로 두고 감쌈 |
| **일부러 한국어** | 이용약관·처리방침 본문(법적 문서, 영어 화면에 "한국어 원문이 기준" 안내), 기사 내용·서버가 주는 자료 이름, 다른 언어로 함께 보여 주는 한국어 이름(`lang="ko"` 표시), 서버 쪽 오류 문장(화면이 코드로 바꿈) |
| **상단 언어 버튼** | 국기+언어 이름을 누르면 한국어/English 메뉴(키보드·Esc 지원). 휴대폰 폭·로그인 전 둘러보기에서도 보임 |
| **검사** | `tsc`·eslint 0 오류, 단위 329개(`i18n.test.ts` 추가, `auth-rules`·`layers`·`flights` 영어 경우 추가), e2e 48개(새 4개: 상단 버튼으로 영어 전환 → 주요 화면 13곳에 한국어가 남지 않음·새로고침해도 유지·설정에서 한국어로 복귀, 법적 문서 안내), build 통과. live 로그인 상태 화면은 직접 확인 필요 |

## 2026-11-19 회원제를 SQL 없이 동작하게 (승인 정보 → Supabase Auth app_metadata)

| 항목 | 내용 |
| --- | --- |
| **배경** | 사용자에게 Supabase 조작 권한이 없어 SQL 실행·관리자 지정을 담당자에게 부탁해야 함 → 시간이 오래 걸림. 서버의 service role 키는 있음 |
| **결정** | 승인 상태·학교 이메일·이름·학번을 profiles 칸 대신 **로그인 계정의 app_metadata**에 둔다(사용자가 못 고치고 서버가 service role 키로만 바꿈, 표 구조를 안 바꿔 SQL 불필요). 관리자는 **서버 환경 변수 `ADMIN_USERNAMES`**. 표시가 없는 계정은 회원제 시작(2026-11-19 00:00 KST) 전에 만든 것만 승인 → 기존 테스터는 바로 로그인, 그 뒤 Supabase에 직접 만든 계정은 대기 |
| **코드** | `lib/auth/member.ts`: `memberStatusOf`·`LEGACY_MEMBER_CUTOFF`·`parseAdminUsernames`·`roleOf`·`memberInfoOf`. 서버 `accountOf`가 getUser 결과(app_metadata·created_at)와 환경 변수로 판단(DB 조회 없음 — SQL 전에도 기존 계정이 막히지 않음). 가입: app_metadata에 `member_status: pending`·가입 정보·동의 기록, 학교 이메일·학번 중복은 계정 목록으로 확인. 관리자 API: `listUsers`·`updateUserById`(승인)·`deleteUser`(`lib/auth/admin-users.ts`) |
| **SQL ③ 수정 (아직 미실행이라 고침)** | `20261118140000_member_approval.sql`은 이제 profiles를 바꾸지 않고 DB 추가 잠금만: `is_member()`가 auth.users의 app_metadata.member_status(+같은 기준 시각)를 읽음, 회원 전용 정책·권한. 언제 실행해도 웹은 그대로 동작 |
| **검사** | 테스트 먼저(`member.test.ts` 상태·기준 시각 경계·관리자 목록·가입 정보, `grants.test.ts` is_member가 같은 기준 시각·profiles 미변경). 단위 321개, `tsc`·eslint 0 오류, e2e 44개. **실제 가입 신청→승인→로그인은 운영 Supabase에 계정이 생기므로 사용자 확인 전 실행하지 않음** |
| **점검·최적화 (기능 변경 없음)** | 회원 확인마다 하던 요금제 DB 조회를 필요한 곳(화면용 사용자 정보·구독자 확인)으로만 옮김. 로그인·`/api/auth/me`가 Supabase Auth 확인(getUser)을 최대 3번 → 1번(확인한 세션 재사용, `userOf`·`personalRepoOf`). 저장소를 만들 때 세션 확인과 같은 클라이언트 사용. 비회원 첫 화면 코드는 필요할 때만 받음(회원·시연 모드 화면 번들에서 빠짐). 안 쓰는 `sessionUser` 삭제. 검사: `tsc`·eslint 0 오류, 단위 321개, pytest 165개, 파이프라인 dry-run, `next build`, e2e 44개, live로 빌드한 서버(3300)에서 비회원 API 직접 요청(news·기사·시세·비행기·상태·관심·관리자 401, 내 정보 200 user null, 지진 200 공용 캐시)과 첫 화면·회원 전용 안내 확인 |
| **남은 일 (사용자)** | `.env.local`·배포 환경에 `ADMIN_USERNAMES`(테스터 아이디), `NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS` → live로 실행해 테스터 로그인·관리자 화면·가입 신청→승인 확인. SQL·Auth 설정은 담당자에게 나중에(급하지 않음) |

## 2026-11-18 회원제: 가입 → 관리자 승인 → 로그인, 비회원은 둘러보기만

| 항목 | 내용 |
| --- | --- |
| **결정 (사용자)** | 로그인은 아이디·비밀번호 그대로. 가입에 학교 이메일·이름·학번(필수) — 인증 메일 없이 관리자가 이름·학번을 명단과 대조해 승인. 승인 전에는 로그인 거부. 승인된 회원에게는 기사 본문(피드 요약)·언론사 이미지를 다시 보여 줌(수업 목적 범위 — 본문 번역은 계속 안 함). 비행기는 회원만. 잠금은 live만(시연 모드는 개발·자동 테스트용으로 열어 둠 — **공개 배포에 시연 모드를 쓰지 않는다**). 기존 계정(테스터)은 승인 상태로 유지. 관리자 화면에서 승인·거절·탈퇴 처리 |
| **규칙** | `lib/auth/member.ts`: `memberAccess`(live: 로그인 전 401, 승인 대기 403), `adminAccess`, `canAdminRemove`(자기 자신·다른 관리자 불가), `parseAdminAction`(approve/remove만), `isPublicPath`(/, 로그인, 회원가입, 약관, 처리방침, 출처). 가입 검사(`validateSignup`): 학교 이메일은 허용 도메인과 **정확히** 같아야(비슷한 주소 거부), 도메인 설정이 없으면 가입 닫힘, 이름 2~30자, 학번 숫자 5~12자리, 상태·역할은 요청에서 받지 않음 |
| **서버** | `requireMember()`를 뉴스·기사·시장·국가·대상·상태(`publicRepo`), 관심·피드·알림(`personalRepo`), 시세(`/api/quotes/*`), 비행기에 적용. 가입은 승인 대기로 만들고 로그인시키지 않음(학교 이메일·학번 중복 409). 로그인은 비밀번호가 맞아도 승인 전이면 세션을 지우고 403. 관리자 API `/api/admin/users`(목록), `/api/admin/users/[id]`(승인·삭제). **캐시**: live 응답은 기본 `private`(회원이 받은 응답이 CDN에 남아 비회원에게 나가지 않게), 지진·위성만 공용 캐시 |
| **DB** | `20261118140000_member_approval.sql`: profiles에 status(기본 pending)·role(기본 member)·school_email·full_name·student_id(유일)·created_at, 기존 계정 approved, 가입 트리거가 학교 이메일·이름·학번을 옮김(상태·역할은 안 옮김), `is_member()`(자기 행만, security definer), 기사·분석·번역 제목·관계·매칭·시세·예측 읽기 정책을 회원 조건으로 바꾸고 anon 권한 회수. 카탈로그(나라·대상·별칭·관계·종목 목록)는 공개 유지 |
| **화면** | live 비회원 첫 화면: 로그인 + "로그인 없이 둘러보기"(지구본 전체 화면·위성·지진·나라 이름 말풍선만 — 나라 고르기·검색·이름표·뉴스·시세·비행기 없음). 그 밖의 회원 화면은 "회원 전용" 안내. 비회원 헤더는 로그인·회원가입만(메뉴·검색·알림·언어 숨김). 가입 화면에 학교 이메일·이름·학번, 신청 후 "승인 대기" 안내. 관리자 메뉴 → `/admin`(승인 대기·회원 목록, 승인·거절(삭제)·탈퇴 처리). 기사 상세에 언론사 제공 요약을 다시 표시(번역 없음). 처리방침·약관·출처 문구 갱신 |
| **검사** | 테스트 먼저: `member.test.ts`(15개), `auth-rules.test.ts`(학교 이메일·이름·학번·도메인 미설정·상태/역할 무시), `plan.test.ts`(비행기 회원 전용), `grants.test.ts`(마이그레이션을 순서대로 적용하도록 바꿈 — revoke·drop policy 반영. 회원 전용 표 8개 anon 0·authenticated select, is_member, 기본 pending·기존 approved, 상태·역할·신원 칸 사용자 수정 불가), `news-display.test.ts`(회원에게 본문·이미지, 번역은 제목만). 단위 314개, `tsc`·eslint 0 오류, e2e 44개(시연 모드: 가입 새 칸, 관리자 화면·API 409). **live 비회원 화면 확인**: live로 빌드한 서버(3300)에서 비회원으로 첫 화면·둘러보기(레이어는 위성·지진만)·`/news` 잠금·가입 화면 스크린샷, API 직접 요청 news·quotes·flights·countries·admin 401, earthquakes 200(공용 캐시). **실제 가입→승인→로그인·관리자 삭제는 SQL 적용 전이라 미확인** |
| **남은 일 (사용자)** | ① Supabase SQL Editor에서 `20261118140000_member_approval.sql` 실행(**웹 배포 전**) ② 배포 환경 변수 `NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS` ③ 관리자 지정 SQL(docs/RUNBOOK.md 5-1) ④ Supabase Auth에서 "Allow new users to sign up" 끄기 ⑤ 실제로 가입 신청 → 관리자 승인 → 로그인, 거절, 탈퇴 처리 한 번씩 확인 |

## 2026-11-18 AI 제목만 번역 (프롬프트 article-v2) · 본문 번역 창 제거

| 항목 | 내용 |
| --- | --- |
| **프롬프트 article-v2** | `services/ai/prompts/article_v2.md`(v1은 기록용으로 남김): "제목만 번역, 본문은 번역하지 않음(언론사 저작물)" — 모든 번역 `scope: title`·`text: null`·`omitted: false`. 구조화 출력 스키마의 `scope` enum = `title`만. AI 서비스가 응답 직전에 한 번 더 정리(`title_only_translations` — 모델이 본문을 번역해 와도 버리고, 그 때문에 분석을 실패시키지 않음). 버전 `article-v2`(Python `schemas.py`·TS `run-pipeline.ts`·계약 문서). 파이프라인과 AI 서비스는 GitHub Actions 같은 작업에서 같은 코드로 돌아 버전이 함께 바뀜. 버전이 바뀌어도 이미 저장된 기사는 다시 분석하지 않음(새로 들어온 기사만 분석 작업 생성). 본문 번역 토큰이 빠져 기사당 출력 토큰이 줄어듦 |
| **본문 번역 창 제거** | 기사 상세의 "원문 / AI 번역" 전환 버튼과 본문·번역 본문 상자를 없애고, 모든 기사에 "본문은 싣거나 번역하지 않음 + 언론사에서 원문 읽기"만. 제목은 읽는 사람의 언어로 번역한 제목(“AI 번역 제목 · 원제: …”) |
| **검사** | 테스트 먼저: pytest 3개 추가(모델이 본문을 번역해 와도 제목만 응답, 스키마 enum, 옛 버전 요청 422) → 버전 변경 전 실패 확인. 단위 테스트에 TS·Python 프롬프트 버전 일치 확인 추가. pytest 165개, 단위 295개, `tsc`·eslint 0 오류, 파이프라인 dry-run, `next build`, e2e 44개 통과. **실제 AI(Gemini) 호출로는 미확인** — 다음 뉴스 수집 실행에서 분석 성공 여부 확인 필요 |

## 2026-11-18 AI 번역 본문 저장 중단 · 비행기 15분 갱신 · 점검·최적화

| 항목 | 내용 |
| --- | --- |
| **번역 본문 저장 중단** | 파이프라인이 AI 결과를 저장하기 전에 번역을 제목만 남김(`withoutTranslatedText`, `lib/news/display.ts`). 검증은 원본으로 먼저 하고, `analysis_runs.result_json`·`article_localizations.translated_excerpt`에는 번역 본문을 넣지 않음. 마이그레이션 `20261118130000_drop_translated_text.sql`: 이미 저장된 번역 본문 지움 → DB 제약으로 앞으로도 거부(`translated_excerpt is null`, `result_json`의 `translations[*].text`는 null만). 이로써 앞 작업의 "남은 한계"(공개 키로 번역 본문을 읽을 수 있음) 해소. AI는 아직 번역 본문을 만들긴 함(저장만 안 함) — 토큰을 아끼려면 프롬프트·계약을 제목 번역만으로 바꾸는 별도 작업 |
| **비행기 15분 갱신** | 사용자 결정: 계정도 90초 → **15분**(`FLIGHT_REFRESH_SEC = { account: 900, anonymous: 900 }`). 계정 하루 384크레딧만 씀. 그 사이 위치는 화면이 계속 1초마다 예측(최대 17분). 실제 확인: dev 서버 `/api/layers/flights` 4,393대·계정 인증·`refreshSec: 900` |
| **최적화 (기능 변경 없음)** | 비행기 배치(1초마다 수천 대)에서 기체마다 새로 만들던 임시 벡터 2개를 재사용(6천 대면 초당 1만 2천 개 생성 → 0). 마우스 아래 비행기 찾기에서 점마다 행렬 두 번 곱하던 것(`Vector3.project`)을 보기×투영 행렬 하나로 미리 곱해 한 번만 — 같은 결과임을 테스트로 확인 |
| **검사** | 테스트 먼저(`news-display.test.ts` 4개 추가, `flights.test.ts` 주기 900, `flights-layer.test.ts` 최적화 동일 결과 1개). `tsc`·eslint 0 오류, 단위 294개, AI 서비스 pytest 162개, 파이프라인 dry-run, `next build`, e2e 44개 통과(2개 스위치로 건너뜀). SQL은 로컬 Postgres가 없어 **실행해 보지 못함** |
| **남은 일 (사용자)** | 이 push 뒤(파이프라인이 main 코드로 돌므로) Supabase SQL Editor에서 순서대로: ① `20261118120000_hide_article_text.sql`(웹 배포 후) ② `20261118130000_drop_translated_text.sql` |

## 2026-11-18 공개 배포 전 법적 점검 반영 (개인정보·뉴스 저작권·출처 고지)

일반 공개를 가정한 점검(유료화 계획 없음 → 유사투자자문·통신판매·OpenSky 상업 계약은 해당 없음)에서 남은 세 가지를 구현.

| 항목 | 내용 |
| --- | --- |
| **개인정보 (가입)** | 가입 화면에 필수 동의 3개(이용약관 · 개인정보 수집·이용 — 항목·목적·보유 기간·거부 시 불이익을 그 자리에서 표시 · 만 14세 이상) + **선택 동의**(생년월일·성별). 생년월일·성별은 선택 동의를 해야 입력란이 나오고, 동의하지 않으면 서버가 저장하지 않음(최소 수집). 생년월일을 넣었는데 만 14세 미만이면 가입 거부(법정대리인 동의 절차 대신). 동의 기록(약관 버전·시각·선택 동의 여부)은 사용자가 고칠 수 없는 `app_metadata.consents`에. DB 변경 없음(생년월일·성별 칸은 원래 null 허용) |
| **개인정보 (탈퇴)** | 설정 → 회원 탈퇴: 현재 비밀번호로 다시 확인(세션 쿠키와 별도 클라이언트 — 틀려도 로그인 상태 유지) → `auth.admin.deleteUser`. 사용자 ID는 세션에서만. 개인 표는 모두 `on delete cascade`라 가입 정보·관심·워치리스트·피드·알림이 함께 삭제. `POST /api/auth/delete-account` |
| **처리방침·약관** | `/privacy`(수집 항목·목적·보유·위탁·국외 이전(Supabase·Vercel)·14세 미만·권리 행사·안전 조치·쿠키·보호책임자·구제 기관), `/terms`(무료·비영리, AI 결과 한계, 투자 권유 아님, 기사 저작권, 금지 행위, 책임 제한). 시행일 `POLICY_VERSION`(`lib/legal/policy.ts`). **운영자 이름·연락처·Supabase 지역은 환경 변수**(`NEXT_PUBLIC_OPERATOR_NAME`·`NEXT_PUBLIC_PRIVACY_CONTACT`·`NEXT_PUBLIC_SUPABASE_REGION`) — 비어 있으면 처리방침에 "미입력" 경고. 모든 화면 아래에 약관·처리방침(굵게)·출처 링크, 설정에도 |
| **뉴스 저작권** | 언론사 기사는 **제목·원문 링크·짧은 인용(근거, 100자까지)·AI가 쓴 요약**만 내보냄. 피드 요약문(본문)·번역 본문·언론사 썸네일 이미지는 API 응답에서 뺌(`lib/news/display.ts`, Supabase 저장소에서 적용 — 화면만 가린 게 아님). 번역은 제목만. 기사 화면 본문 자리에 "언론사 저작물이라 싣지 않음 + 원문 읽기". 시연용 가상 기사는 그대로. **DB**: 공개 키로 `articles.text`를 읽을 수 있던 것 → 마이그레이션 `20261118120000_hide_article_text.sql`(표 전체 select 회수, text 뺀 칸만 허용). 파이프라인(service_role)은 그대로 |
| **출처·오픈소스** | `/credits`: 뉴스(언론사 7곳·GDELT), AI(Anthropic·Gemini), 시장(KRX·Alpha Vantage·Nasdaq Trader), 지도(NASA BMNG·Natural Earth·world-atlas·country-flag-icons), 레이어(USGS·CelesTrak·OpenSky 인용 문구), 웹·AI 서비스 오픈소스와 라이선스(`lib/legal/credits.ts`) |
| **테스트 먼저** | `auth-rules.test.ts`(필수 동의 3개는 정확히 true, 선택 동의 없으면 생년월일·성별 버림, 만 14세 미만 거부, 탈퇴는 비밀번호만·본문 사용자 ID 무시), `news-display.test.ts` 7개(이미지·본문·번역 본문 제거, 인용 100자·이모지 안 자름, 원본 불변, 시연 기사 유지), `grants.test.ts`(text 칸 비공개, 앱이 읽는 칸은 모두 허용, 뒤 마이그레이션이 다시 열지 않음), `credits.test.ts`(package.json 의존성·실제 라이선스, requirements, 외부 자료 전부 고지). e2e: 가입 동의 흐름, 약관·처리방침·출처 화면과 하단 링크, 시연 모드 탈퇴 409 |
| **검사** | `tsc`·eslint 0 오류, 단위 289개, `next build`, e2e 44개 통과(2개는 구독자 스위치로 건너뜀). 첫 전체 실행에서 모바일 뉴스 칩 1개가 "네트워크 연결" 오류로 실패 → 재실행 통과(이번 변경과 무관). 하단 링크 클릭 이동은 지구본 첫 화면이 무거운 전체 실행에서 느려 이동 확인을 뉴스 화면에서 하도록 바꿈(단독 3회 반복은 홈에서도 통과). 가입·처리방침·설정 화면 스크린샷 확인. **실제 Supabase로 가입·탈퇴는 미확인**(시연 모드에서만 실행) |
| **남은 일 (사용자)** | ① 배포 환경 변수에 운영자 이름·연락처·Supabase 지역 ② 웹 코드 배포 **후** Supabase SQL Editor에서 `20261118120000_hide_article_text.sql` 실행(먼저 실행하면 이전 코드의 기사 상세가 본문 칸을 못 읽어 오류) ③ live에서 가입(선택 동의 있/없음)·탈퇴 한 번씩 확인 ④ 실제 호스팅이 Vercel이 아니면 처리방침 4번 표 수정 |
| **남은 한계** | `analysis_runs.result_json`(AI 결과: 번역 본문·근거 인용 포함)은 공개 키로 여전히 읽힘 — 서버가 이 칸을 읽어야 해서 칸 권한을 막지 못함. 막으려면 AI 결과 저장 시 번역 본문을 빼거나 서버가 service role로 읽도록 바꿔야 함(별도 작업) |

## 2026-11-18 비행기 실시간 위치 (재미 요소 4단계, 구독자 전용)

| 항목 | 내용 |
| --- | --- |
| **결정** | 일반 사용자(로그인 전·일반 요금제·시연 모드)는 레이어 패널에 "✈ 비행기 · 구독자 전용 🔒" + 누르면 안내(자료는 받지 않음). 구독자는 관리자가 SQL로 지정. OpenSky 계정은 아직 없음 → 익명 접속으로 먼저 구현(키를 넣으면 그대로 계정 한도로 바뀜) |
| **요금제** | 마이그레이션 `20261118000000_profile_plan.sql`: `profiles.plan` (`free`/`subscriber`, 기본 free). 사용자 수정 권한 없음(칸 단위 update는 display_language·timezone만). 규칙 `lib/auth/plan.ts`(subscriber 외 값은 모두 free, 시연 모드 403·로그인 전 401·일반 403). 서버 `requireSubscriber()`가 세션에서만 사용자·요금제를 얻음. 요금제는 가입 정보와 따로 읽어 **마이그레이션 전 DB에서도 로그인 정보는 그대로**(요금제만 free) |
| **자료** | `/api/layers/flights` → OpenSky `/states/all`(전 세계 1회 = 4크레딧). 서버가 계정 90초·익명 15분마다만 받아 모든 구독자가 나눠 씀 → 하루 종일 켜 둬도 계정 3,840 ≤ 4,000·익명 384 ≤ 400 크레딧. 429면 OpenSky가 알려 준 시간만큼 기다림. 땅 위·위치 없음·5분 넘게 신호 없는 비행기 제외. 화면 전송은 짧은 배열 형식(5,551대 423KB). 응답은 개인 응답(`private, no-store`) — 공용 캐시에 구독자 자료가 남지 않게 |
| **화면** | 둘러보기 레이어 패널에 "비행기 (실시간 위치)". 수천 대를 InstancedMesh 하나로 그림(비행기 모양, 진행 방향으로 회전, 구름 위 높이, 멀리서 볼수록 크게). 받은 위치에서 속도·방향으로 **1초마다 예측 이동**(최대 갱신 주기 + 2분). 누르면 편명·등록 국가·고도·속도·방향·예측 위치. 상태 줄에 대수·출처(계정/익명)·기준 시각·갱신 주기 |
| **테스트 먼저** | `plan.test.ts` 7개(요금제 읽기·401/403·시연 모드), `grants.test.ts`에 plan 칸 사용자 수정 불가 1개(마이그레이션 전 실패 확인), `flights.test.ts` 13개(OpenSky 정리·제외 규칙·형식 오류·짧은 형식·대원 항로 이동·예측 상한·가까운 비행기·하루 크레딧), `flights-layer.test.ts` 5개(지구본 좌표·기수 방향·오른손 좌표계·크기·높이). e2e 1개: 시연 모드에서 API 403 `SUBSCRIBERS_ONLY`·`no-store`, 패널 잠금·안내, 예전에 켜 둔 기록이 있어도 자료 요청 0건 |
| **검사** | `tsc`·eslint 0 오류, 단위 265개, `next build`, e2e 42개 통과. 실제 OpenSky(익명) 서버 코드로 5,551대 수신·캐시 재사용 확인(남은 크레딧 392). 화면은 구독자 판정만 임시로 켜고 실제 자료로 확인 후 되돌림: 5,551대 표시, 확대 시 비행기 모양·방향, 클릭 → "CCA1523 · 고도 7,963m · 901km/h" |
| **구독자 전용 임시 해제** | 사용자 요청: 스위치 `FLIGHTS_SUBSCRIBERS_ONLY = false`(`lib/auth/plan.ts`) — **로그인 안 해도(시연 모드 포함) 누구나** 비행기를 켤 수 있음. 서버(`/api/layers/flights`)와 화면(잠금 표시)이 같은 스위치를 따름, `true`로 바꾸면 다시 구독자 전용(요금제 칸·권한 규칙·테스트는 그대로 둠). OpenSky 호출 수는 그대로(서버가 주기마다 한 번 받아 공유). 테스트: `canSeeFlights` 3개 추가, e2e는 스위치에 따라 둘 중 하나만 실행(지금은 "누구나 켬 + 오프라인 오류 표시"). 실제 확인: 로그인 없이 dev 서버 `/api/layers/flights` 200·5,080대·**OpenSky 계정 인증 성공(90초 갱신, 남은 크레딧 3,996)**, 화면에 잠금 없음. 갱신 주기 글자 "90초"가 "2분"으로 반올림돼 보이던 것 수정 |
| **비행기 마우스 강조** | 비행기에 마우스를 올리면 흰 기체 + 하늘색 고리로 강조(1.9배), 커서 옆 말풍선 "✈ 편명 · 고도 · 속도", 손가락 커서, 그 아래 나라 이름 말풍선은 숨김. 찾는 방법을 **화면 픽셀 기준**으로 바꿈(`pickFlightOnScreen`, 14px 안 가장 가까운 비행기, 지구 뒤편 제외) — 비행기는 땅보다 떠 있어 땅 위 위치로 찾으면 비스듬히 볼 때 어긋남. 클릭도 같은 기준이라 강조된 비행기가 선택되고, 그 아래 나라보다 비행기가 먼저(터치는 24px). 드래그 중·터치·이름표 위에서는 강조 안 함(이름표가 클릭을 가져가므로). 마우스 이동은 한 프레임에 한 번만 계산, DOM을 직접 바꿔 React 다시 그리기 없음. 테스트 먼저: 화면 고르기 4개·말풍선 글자 2개. 실제 확인: 마우스 올림 → "✈ KAL969 · 8,146m · 736km/h", 나라 말풍선 숨김, 클릭 → 정보 카드, 치우면 사라짐. 단위 274개·e2e 42개 통과 |
| **남은 일 (사용자)** | (구독자 전용으로 되돌릴 때) ① Supabase SQL Editor에서 마이그레이션 실행 ② 시연 계정을 구독자로: `update public.profiles set plan = 'subscriber' where username = '<아이디>';` ③ OpenSky 계정 + API 클라이언트 → `.env.local`·배포 환경에 `OPENSKY_CLIENT_ID`·`OPENSKY_CLIENT_SECRET` ④ 실제 결제·상업 출시 전 OpenSky 상업 이용 문의 |

## 2026-11-17 확인

| 검사 | 결과 |
| --- | --- |
| 한국 예측 | 07:27 저장, 장 시작 전 = 유효(코스피 하락 44%·코스닥 하락 42%). 채점은 다음 날 |
| 11/16 채점 | 4종목 모두 적중(전부 하락). 유효 예측 누적: 채점 8건 중 6건 적중, 무효(늦은 저장) 6건 별도 |
| **미국 예측 실패** | Supabase 예약은 21:30 정시 발송(204), GitHub #13 실행에서 뉴스 수집까지 정상, Forecast 단계가 `AI_PROVIDER_ERROR`(Gemini 5xx 서버 오류)로 실패. 13:34 GitHub 자체 예약 실행(#12)도 실패. 수동 재실행 #14도 실패 |
| 수동 저장 | 23:09 로컬에서 같은 코드(`app.predict.run_predict`, 실패 시 재시도)로 실행 → SPY 하락 45%·QQQ 하락 42% 저장, DB 판정 장 시작(23:30) 전 = 유효. 같은 날 저장 없이 시험한 결과(상승 50·52%)와 방향이 달랐음 — 모델 출력이 실행마다 달라질 수 있음 |
| 남은 것 | 예측 단계에 재시도 없음 → 한 번의 Gemini 서버 오류로 그날 예측이 빠짐. MVP 후 재시도(지수 대기 2~3회) 추가. 기사 상세 "AI 번역(한국어)"에 영어 원문이 그대로 저장된 경우가 있음(검증 규칙이 번역 언어를 확인하지 않음) |

---

# STATUS — 2026-11-16

## 2026-11-16 확인

| 검사 | 결과 |
| --- | --- |
| **재미 요소 기획** | [기획자료/GlobeBrief_재미요소_기획서.md](../기획자료/GlobeBrief_재미요소_기획서.md): 위성·지진·분쟁지역·비행기(구독자 전용)·여행 추천·관광 통계·영상 7개 기획, 자료 출처와 이용 조건(OpenSky 상업적 이용 문의, UCDP 토큰, ACLED 미사용), 준비할 키, 구현 순서. 결정 3개 남음(비행기 일반 사용자 화면, 분쟁 "전쟁" 기준, 여행 추천 비중) |
| **재미 요소 1단계 구현 (레이어 틀·위성·지진)** | **둘러보기(전체 화면)에서만** 보인다. 조작 버튼 "지구본 레이어" → 위성·지진 켜기/끄기(브라우저에 기억). 레이어 버튼·패널·상태·정보 카드를 쓰는 동안에는 지구본 회전이 멈추지 않음(`data-rotation-control`). ① **위성**: 서버 `/api/layers/satellites`가 CelesTrak 궤도 자료(ISS·톈궁·허블·`NAME=KOMPSAT` 아리랑/천리안, 11개)를 2시간 캐시 → 브라우저가 `satellite.js` 6.0.2로 1초마다 위치 계산. 점 대신 **실제 모양을 본뜬 3D 모형**(ISS 트러스+태양전지판, 톈궁 T자, 허블 원통, 아리랑 금박 몸체+카메라, 천리안 긴 태양전지판+안테나; `components/brief/satelliteModels.ts`), 보이도록 크게 그림(비율 아님), 한국 위성은 주황 빛. 정지궤도는 표시 높이를 줄임. 누르면 이름·고도·속도. ② **지진**: `/api/layers/earthquakes`가 USGS 규모 4.5 이상·최근 7일(10분 캐시). 진앙 = 빨간 점(크기 = 규모, 확대할수록 작아짐), **피해 범위 원 = USGS ShakeMap 진도 VI(약한 피해 시작) 등고선까지의 최대 거리**(최대 진도 VI 이상 지진만, 상세·등고선 1시간 캐시, 날짜변경선에서도 원이 안 갈라짐). 11/16 실제: 112건 중 원 2건(파푸아뉴기니 M5.8 반경 약 15km, 필리핀 M5.5 약 7km) → 규모 5~6은 피해 범위가 작아 확대해야 보임. ShakeMap을 못 받으면 감추지 않고 상태에 표시. `LAYERS_OFFLINE=1`이면 외부 호출 없음(E2E). **satellite.js 7.x는 WebAssembly 묶음 때문에 `next build`가 멈춰 6.0.2 사용** |
| 검사 (재미 요소 1단계) | 단위 테스트 먼저(`tests/unit/layers.test.ts` 29개: TLE 읽기·잔해 제외·ISS 위치/고도/속도·한국어 이름·모형 종류·USGS 정리·거리·피해 반지름·원 모양·날짜변경선). `tsc`·eslint 0 오류, `npm run test` 222개, e2e 40개 전부 통과(레이어는 둘러보기에서만·오프라인 오류 표시·켠 상태 기억·고르는 동안 회전 유지). 실제 자료로 확인: 지진 112건·위성 11개, 위성 이름표 "허블 우주망원경 · 고도 469km"·"아리랑 2호 · 고도 694km", 정보 카드, 3D 모형·피해 범위 원 스크린샷. **사고**: PowerShell로 한 줄 바꾸다 `BriefGlobe.tsx` 한글이 모두 깨짐(위성 이름표 "고도" 깨짐) → git에서 복원 후 다시 수정, 변경 파일 전부 깨짐·BOM 없음 확인 |
| 점검·최적화 (기능 변경 없음) | 오류는 없었음. 최적화: 위성 위치가 1초마다 바뀌어 지구본이 다시 그려질 때마다 표시 함수(나라 색·높이·이름표, 진앙 크기·색, 위성 모형)가 새로 만들어져 react-globe.gl이 나라 다각형 등을 매초 다시 계산하던 것 → 함수를 고정(`useCallback`·모듈 함수)해 쓰는 값이 바뀔 때만 다시 계산. 위성 궤도 계산 캐시·서버 피해 범위 캐시에 상한·만료 정리(오래 켜 두어도 메모리가 쌓이지 않게). 위성 모형 코드의 무의미한 식·덮어쓰는 값 정리, 진도 기준 6을 `DAMAGE_MMI`로. 검사: `tsc`·eslint 0 오류, 단위 222개, AI 서비스 pytest 통과, `next build` 성공, e2e 40개 통과, 실제 자료(지진 111건·피해 범위 2건·위성 11개)로 화면·진앙 툴팁·정보 카드 확인 |
| **지구본 선명도·국경 개선** | ① **지구 사진**: three-globe 예제 4k(확대하면 뭉개짐) → NASA Blue Marble NG 원본(2004년 4월, 21600×10800)에서 만든 **8k**(큰 화면)·4k(휴대폰·8k 미지원 GPU) WebP. 2k를 먼저 입혀 빨리 보이고 선명한 사진을 받으면 바꿔 끼움. 그래픽 카드 없이 CPU로 그리는 환경(SwiftShader 등)은 2k만(`lib/globe/texture.ts` — 큰 사진 올리는 데만 몇 초 멈춤). 큰 화면은 구름 4k, 구름 최대 불투명도 0.6→0.45, 휴대폰 화면 배율 상한 1.5→2. ② **국경**: Natural Earth 1:1억1천만(110m) → **1:5천만(50m)**. 원본 그대로는 브라우저가 14초 멈춤(러시아 본토가 날짜변경선에서 +180→-180으로 건너뛰어 면 나누기 8초, 섬 조각 1,616개) → `lib/globe/borders.ts`: 1,000km² 미만 섬 제외(제주도 유지, 나라의 가장 큰 땅은 항상 유지)·경도 잇기·약 3km 단순화, `scripts/build-globe-borders.ts`로 미리 만든 `public/data/countries-globe.json`(574KB, 약 3.4만 점, 110m의 약 3배). 보이지 않던 다각형 옆면은 만들지 않음. ③ **어긋남 수정**: 촘촘한 국경에서 국경 층이 떠 있어(나라 22km·선택 76km) 비스듬히 보면 지도와 어긋나 보이던 것 → 높이를 땅에 붙임(나라 0.0015, 선택한 나라는 구름이 보일 때만 구름 위 0.0068, 가까이 가면 0.002), 면 나누기 5°→2°로 땅 아래로 파고들지 않게. 선택 가능한 나라 목록(174개)은 그대로 — 50m에만 있는 작은 나라·섬(싱가포르·홍콩 등 66개)은 국경만 표시 |
| 검사 (선명도·국경) | 단위 테스트 먼저: `tests/unit/borders.test.ts`(넓이·제주도 유지/울릉도 제외·러시아 경도 잇기·남극 유지·단순화 오차·생성 파일이 규칙과 같은지), `tests/unit/globe-texture.test.ts`(8k/4k/소프트웨어 2k). `tsc`·eslint 0 오류, 단위 239개 통과. 속도(소프트웨어 렌더링, 휴대폰 화면, 첫 15초 긴 작업): 이전 합 3.7초·최장 0.6초 / 50m 그대로 15초·최장 14초 / 최종 합 4.6~6.9초·최장 0.5~0.7초. 스크린샷으로 한국 확대 시 선택 영역·제주도가 땅과 맞는 것 확인 |
| **첫 정시 예측 (Supabase 예약)** | 코스피·코스닥 11/16 예측이 **07:25 저장, 장 시작(09:00) 전 = 유효**. 둘 다 하락(상승확률 45%·44%), 뉴스 40건 반영. 채점은 오늘 21:30 실행에서. 지금까지 채점 10건 중 적중 4(유효 예측 2건은 2/2 적중) |
| 최신 기사부터 분석 | 11/16 실행마다 그 실행에서 들어온 기사부터 분석됨(분석된 기사 수집 시각 = 실행 시각) |
| 한국어 단위 숫자 | 수정 후 한국어 기사 분석 28건 중 숫자 실패 2건, 둘 다 같은 기사 "…670조": NFKC가 "…"를 "..."로 바꿔 숫자 앞 "." 때문에 금액으로 안 읽힘 → 숫자 바로 뒤의 "."·","만 막도록 수정(공통 사례 24개로 늘림, 먼저 실패 확인). `npm run test` 172·pytest 148·tsc·eslint 통과 |
| **영어 기사 숫자 검증** | 영어 기사 63건 중 28건이 `NUMBER_NOT_IN_SOURCE`: "October"→"10월", "Nov. 16"→"11월 16일", "third quarter"→"3분기", "1m"→"100만", "five"→"5"처럼 원문의 단어를 한국어 요약에서 숫자로 쓴 경우. 원문 쪽에서 달 이름(대문자만, 동사 "may" 제외)·서수·수 단어(twenty-five, two million)·`1m`/`10k`를 숫자로 인정(Python `validate.py`, TS `text.ts` 동일). AI가 직접 계산한 합계(2+4→6)·틀린 달은 계속 거부. 공통 사례 38개(먼저 실패 확인). 실패 28건의 "원문에 없는 숫자"를 새 규칙으로 다시 확인: **25건 해결**, 남은 3건은 원문에 없는 환산·숫자(거부가 맞음). `npm run test` 186·pytest 162·tsc·eslint 통과. 실제 적용은 push 후 다음 수집부터 |
| **지구본 둘러보기** | 홈 지구본 조작 버튼에 "전체 화면으로 둘러보기"(⛶) 추가. 누르면 같은 지구본이 브라우저 창 전체(우주 배경)로 커지고 헤더·뉴스·국가 카드·이슈 띠는 가려짐 → 보던 위치·선택한 나라 유지. 나가기: 오른쪽 위 "나가기" 또는 Esc(포커스는 ⛶ 버튼으로 돌아옴). 둘러보기 중 나라 클릭 → 확대 + 말풍선 "자세히 보기" → 누르면 둘러보기를 끝내고 국가 카드 열림. 조작 버튼은 작고 반투명(마우스 올리면 선명) |
| **자동 회전** | 둘러보기에서만. **들어가자마자** 천천히 회전(한 바퀴 약 3분). 클릭·드래그·휠·키 입력이 오면 바로 멈추고, 그 뒤 30초 동안 입력이 없으면 다시 회전. 조작 버튼의 "자동 회전"(⟳)으로 끔/켬(다시 켜면 바로 회전). OS의 '동작 줄이기' 설정이면 회전 안 함. 파일: `components/brief/useAutoRotate.ts`, `HomeDashboard.tsx`, `BriefGlobe.tsx`(`autoRotate`, `onLabelClick`, 이름표 `action`) |
| **회전 버튼(▶/⏸)** | 둘러보기 조작 버튼에 "지구본 회전" 추가. 멈춰 있을 때 누르면 즉시 회전, 회전 중 누르면 멈춤. 버튼 모양은 **실제 회전 상태를 그대로 따름**: 사용자가 조작해서 멈추면 ▶, 30초 뒤 자동으로 다시 돌면 ⏸. ⏸로 멈춰도 자동 회전(⟳)이 켜져 있으면 30초 뒤 다시 회전(버튼 누름도 조작으로 봄). 자동 회전이 꺼져 있어도 ▶로는 회전 가능 |
| **같은 나라 다시 누르면 선택 취소** | 지구본에서 이미 선택한 나라를 한 번 더 누르면 선택 해제(국가 카드 ✕와 같음, 처음 위치로 돌아감). 대시보드·둘러보기 모두. 규칙 `lib/globe/select.ts` `nextSelection` + `tests/unit/globe-select.test.ts` 3개(먼저 실패 확인). 검색·관심 국가 버튼은 그대로(누르면 선택만) |
| **시작 화면 = 전체 지구본, 선택 없음** | 예전: `/`로 들어오면 첫 관심 국가(없으면 대한민국)를 자동 선택·확대. 이제 `/`는 아무 나라도 선택하지 않고 전체 지구본(동아시아 가운데)을 보여줌. 주소에 `?country=JP`가 있을 때만 그 나라를 엶. 국가 카드 ✕·선택 취소 시 주소에서 `country`를 지움(`/`). 시작 고도는 영역 비율로 계산(`lib/globe/zoom.ts` `homeAltitude`: 넓은 화면 2.2, 세로로 긴 휴대폰은 지구 전체가 들어오게 더 멀리) — 단위 테스트 3개 먼저(실패 확인). 축소 한도도 시작 고도 이상으로. 둘러보기의 안내 문구가 휴대폰에서 "나가기" 버튼과 겹쳐 좁은 화면에서는 아래로 내림. e2e 1개 추가(시작 화면 선택 없음·카드 닫으면 `country` 사라짐) |
| 검사 | e2e 3개 추가(창 가득·Esc 복귀, 자동 회전 규칙·끄기, 회전 버튼·상태 따라가기 — Playwright 가짜 시계). `tsc`·eslint 0 오류, `npm run test` 173개, **e2e 34개 전부 통과**. 지구본 클릭은 WebGL 화면 위치로만 누를 수 있어 e2e에서 불안정(지구본 준비·이동 타이밍) → 선택 취소는 단위 테스트 + 수동 Playwright 스크립트로 확인: `?country=JP`에서 가운데 일본을 다시 누르자 `history.replaceState("/?country=")` 호출(선택 해제). 회전 버튼 ⏸/▶ 전환 스크린샷 확인. **기존 e2e 타이밍 문제**: SC-01(검색 → 일본)·"country without market data"(`/?country=FR&tab=news`)가 병렬 실행에서 자주 실패 — 변경 전 코드에서 각각 6/6, 7/8 실패(변경 후 1/3, 4/8), 순차 실행 SC-01 4/4 통과. 이번 변경과 무관, 별도 확인 필요. 1440px·390px 스크린샷 확인 |
| 검사 (시작 화면 변경 후) | `tsc`·eslint 0 오류, `npm run test` 176개, e2e 36개 중 35개 통과. 실패 1개는 "country star before login"(로그인 화면에 "관심 국가 등록은 로그인 후 사용할 수 있습니다" 문구가 안 뜸) — **변경 전 코드에서도 6/6 실패**(변경 후 4/6). 위 SC-01·FR과 함께 별도 확인 필요. 시작 화면(1440px·390px)·휴대폰 둘러보기 스크린샷 확인 |
| **CI 실패 (`f6b076a` 기능 추가)** | GitHub API로 로그 확인: `web` 작업의 e2e만 실패(lint·typecheck·unit 176·build·pipeline·`ai` pytest 통과). ① "auto-rotate" 테스트(재시도에서 통과): 가짜 시계도 실제 시간만큼 흘러 느린 CI에서 "29초 뒤 아직 멈춤" 확인 전에 30초가 지남 → 20초/31초로 여유를 둠. ② "country star before login"(재시도까지 실패): 2.6초짜리 안내 문구를 로그인 화면 이동 **뒤에** 찾아서 느린 CI에서 놓침 → 누르자마자 확인하도록 순서 변경. ③ 지구본과 무관한 SC-01·FR·☆ 테스트는 `withoutGlobe`(WebGL 끔)로 실행 — 그래픽 카드 없는 환경에서 CPU로 그리는 지구본이 화면 갱신을 밀어 흔들림. 이 PC에서 CI처럼 순차 실행 시 수정 전 18/18 통과(재현 안 됨), 수정 후 병렬 전체 e2e 36/36 통과. **CI 재실행 결과는 push 후 확인 필요**. 로컬 `services/ai/.venv`에 `google-genai`·`tzdata`가 빠져 있어 설치 후 pytest 통과 |

---

# STATUS — 2026-11-15

## 2026-11-15 확인

| 검사 | 결과 |
| --- | --- |
| 알림 수정 후 수집 | 11/14 01:09 이후 자동 수집 5회 모두 새 기사 0건 — GDELT가 6개 쿼리 전부 429/fetch failed. 직접 단건 요청도 429. 알림 0건은 규칙이 아니라 기사가 없어서였음 |
| **RSS 추가** ([ADR 0006](adr/0006-rss-news-source.md)) | `lib/providers/news/rss.ts` + 테스트 9개(먼저 작성, 1개 실패 → 태그 제거 수정). 피드 11개 응답 확인. `--provider rss --dry-run`: 245건(ko 183·en 62), 발행 시각 245/245, 요약문 201 |
| RSS live 수집 | 245건 저장. 첫 분석 20건 중 10건 검증 실패(`EVIDENCE_OUT_OF_RANGE` 8) |
| **분석 버그 수정** | 원인: 인용문은 제목과 정확히 같은데 끝 위치가 길이+1 → 파이썬 슬라이스가 범위를 잘라 같다고 판단해 `resolve_offsets`가 위치 보정을 건너뜀. `tests/test_validate.py`에 재현 테스트 먼저(실패 확인) → 범위 확인 추가. `services/ai` pytest 전체 통과. 다음 실행 분석 성공 15/20(남은 실패: `NUMBER_NOT_IN_SOURCE` 2 — "2천조원"→"2,000 trillion" 같은 한국어 단위 숫자, `EVIDENCE_NOT_IN_SOURCE` 1) |
| **첫 알림** | 알림 8건 생성: 시연 계정 A 4건(미국·엔비디아), B 4건. 같은 기사의 여러 관심 대상은 한 알림으로 묶임. 피드 A 14·B 74 |
| 설정 | 워크플로·`.env.example`·로컬 `NEWS_PROVIDER=rss,gdelt`. `npm run test` 138개·`tsc`·eslint 통과 |
| GitHub 수집(RSS) | `News pipeline` 수동 실행(#107) 성공: GitHub 러너에서 RSS 248건 수신(오류는 GDELT 5개뿐), 중복 제외 1건 신규, 알림 누적 14(시연 계정 A 7) |
| **관계 자료** | 공식 출처 9개 조사·페이지 직접 확인 → [관계자료.md](관계자료.md), SQL `supabase/relations/20261115_relations.sql`. 사용자 승인 후 DB 입력(approved·synthetic=false 9건). 롤백 시험으로 SQL 먼저 검증 |
| **간접 연결 확인** | 관계 포함 실제 기사 3건 직접 분석: "삼전닉스" 기사 → SK하이닉스 간접(high, `rel-sk-hynix-supplies-nvidia`)·삼성전자 간접(medium, `rel-samsung-elec-semiconductor`) **검증 통과**, "中 엔비디아 칩 의존" → 반도체 간접 통과, 제목만 있는 기사의 간접 시도는 `TITLE_ONLY_INDIRECT`로 거부(규칙대로). 직접 호출이라 DB 미저장 — 이후 수집분부터 반영 |
| **시연 화면 점검** (Playwright, live, 1440px) | 팀원의 새 로그인은 **아이디 → `아이디@users.globebrief.invalid`** 방식이라 이메일로 만든 테스트 계정이 로그인 불가 → 같은 계정의 로그인 주소·profiles.username만 변경: A=`globebrief_demo`, B=`globebrief_test_b`(비밀번호·관심·알림 유지, `.env.test.local` 갱신). 로그인 → 관심 설정(뉴스 알림 대상 4/10) → 피드(연결 이유 보기·왜 이 소식을 받았나요) → 알림 17건(이유 포함) → 시장(코스피·코스닥·환율, 11/13 종가) → 지구본 모두 동작 |
| **분석 읽기 정책 버그** | 기사 상세에 AI 요약·근거·번역이 안 나옴 → API `analysis: null`. 원인: `analysis_read` 정책의 `a.latest_analysis_id = id`가 EXISTS 안에서 `a.id`로 해석돼 항상 거짓(10/14 init부터, demo에선 안 드러남). `tests/unit/rls-policies.test.ts` 먼저(실패 확인) → 마이그레이션 `20261115000000_fix_analysis_read_policy.sql` DB 적용. anon·authenticated 모두 성공 분석 186건 조회 가능, 실패 분석은 계속 비공개. 기사 상세에 AI 요약·모델·번역·연결 근거(원문 인용) 표시 확인. `npm run test` 141개·tsc·eslint 통과 |
| 간접 연결 (자동 수집) | 관계 입력 후 자동 수집 분석에서 간접 매칭 10건(기사 7건). 시연 계정 피드에 SK하이닉스·반도체 간접(medium) 기사 들어옴 |
| **GDELT 조기 중단** | 11/13부터 GDELT가 전부 거부하는데도 매 실행 6개 쿼리를 다 기다려 Actions 시간 낭비. 첫 `GDELT_RATE_LIMITED` 또는 연속 2회 실패면 나머지는 `GDELT_SKIPPED`로 건너뜀(`gdelt.ts`). `providers-retry.test.ts` 3개 먼저 작성 |
| **최신 기사부터 분석** | 하루 RSS 약 250건 > 분석 상한 100건이라 오래된 순 처리로는 오늘 기사가 분석 안 됨(대기 339). `claim_jobs`를 `created_at desc`로(`20261115120000_claim_newest_first.sql`, 다른 조건·권한 동일). `tests/unit/jobs.test.ts` 먼저(실패 확인) → DB 적용. 롤백 시험: 5건 가져온 것이 남은 대기 건보다 모두 최신, 롤백 후 잔여 0 |
| **한국어 단위 숫자 검증** | 실패 사례 확인: "4억"→400 million, "5천800만달러"→58 million, "4조6천억"→4.6 trillion, "271억원"→27.1 billion, "1천681가구"→1,681, "4시간반"→4.5. 단위가 붙은 금액은 **값으로 비교**(Python `validate.py` `source_numbers`/`claimed_numbers`, TS `text.ts` `sourceNumbers`/`claimedNumbers`). 자릿수 틀림("4억"→400 billion)·없는 숫자(670조→470)는 계속 거부. 공통 사례 22개 `fixtures/number-units.json`을 양쪽 테스트가 같이 사용(먼저 작성, 실패 확인) |
| **로그인 전 401 오류** | 로그인 확인용 `/api/me/preferences` 요청을 브라우저 세션이 없으면 보내지 않음(`AppProvider.tsx`; 서버 인증은 그대로). Playwright: 로그아웃 상태 `/api/me/*` 요청 0·콘솔 오류 0, 시연 계정 로그인 시 preferences·notifications 200 |
| 검사 | `npm run test` 170개·`tsc`·eslint·`services/ai` pytest 146개 통과. build·e2e는 미실행 |
| 남은 것 | AI 브리핑 화면은 "준비 중" 문구(시연에서 제외 권장) |

---

# STATUS — 2026-11-14

> MVP 발표(11/18) 준비 계획과 관계 자료 양식: [MVP_발표준비.md](MVP_발표준비.md)

## 2026-11-14 확인

| 검사 | 결과 |
| --- | --- |
| 예측 기록 (11/11–11/13) | 8건 저장, 6건 채점. **유효(장 시작 전 저장) 4건뿐**: 미국 11/11 SPY·QQQ(둘 다 틀림), 미국 11/13 SPY 48%·QQQ 42%(11/13 23:14 로컬 수동 실행, 채점 대기). 한국 11/12·11/13, 미국 11/12는 `before_open=false`(무효) |
| 원인: GitHub 예약 지연 | 07:20 예약 → 12:09·11:42 시작, 21:30 예약 → 다음 날 05:17 시작(4–8시간 지연, `pipeline_runs` 시각으로 확인). 수동 실행(workflow_dispatch)은 즉시 시작 |
| 대책: Supabase 정시 실행 | `supabase/migrations/20261114000000_scheduler.sql` 작성(pg_cron 07:20·21:30 KST → GitHub API로 `Predictions` 시작, 토큰은 Vault `github_dispatch_token`, 함수는 `private` 스키마·anon/authenticated 실행 불가). 테스트 `tests/unit/scheduler.test.ts` 5개(먼저 실패 확인). Claude Code 권한 검사가 운영 DB 설치를 막아 **사용자가 SQL Editor에서 실행(11/14)**. 확인: pg_cron·pg_net 설치, 예약 2개(`globebrief-predict-kr` 20 22 * * 0-4, `globebrief-predict-us` 30 12 * * 1-5) 활성, 함수는 anon·authenticated 실행 불가·private 스키마 접근 불가. 이후 Vault에 `github_dispatch_token` 저장(93자, `github_pat_` 형식). **시험 성공**: `select private.dispatch_workflow('markets.yml')` → GitHub API 204(00:58:32 KST) → `Market refresh` 실행이 시세를 00:59:06에 기록(**34초**). 첫 정시 예측은 11/16(월) 07:20 KR |
| 팀원 변경 병합 후 | Pull 후 `npm run test` 126개(스케줄러 테스트 포함), `tsc` 통과, `services/ai` pytest 통과. 팀원 마이그레이션 2개(`watchlist`, `profile_signup`) **DB 적용 완료**: watchlist는 anon 접근 없음·authenticated 조회/추가/삭제, profiles에 username·birth_date·gender 추가(사용자 수정 불가), handle_new_user anon 실행 불가 |
| **알림 0건 원인** | 실제 DB 피드 매칭 67건 중 61건이 `no_published_at`으로만 보류(나머지 6건은 관련성 medium). GDELT는 발행 시각이 없고, 어댑터가 받은 seendate(`seen_at`)를 저장하지 않아 GDELT 기사는 알림이 생길 수 없는 구조였음 |
| 알림 수정 | `delivery.test.ts`에 4개 테스트 먼저(1개 실패 확인) → `delivery.ts`가 `published_at ?? source_seen_at`으로 늦은 수집 판단(발행 시각 우선, 둘 다 없으면 보류 유지). 마이그레이션 `20261114120000_article_source_seen.sql` DB 적용, 파이프라인이 `source_seen_at` 저장·전달. `npm run test` 129개·`tsc`·eslint 통과. 로컬 live 실행은 GDELT 6개 쿼리 모두 실패(fetch failed·rate limit)로 새 기사 0건 → 수정 전 기사 9건 배달은 알림 0(예상대로). **실제 알림 생성은 Push 후 다음 자동 수집에서 확인 필요** |
| 로컬 설정 | 팀원이 키 이름을 `ALPHA_VANTAGE_API_KEY`로 변경 → 로컬 `.env.local`에 같은 값으로 추가(예전 `MARKET_API_KEY` 줄도 남김) |

---

# STATUS — 2026-11-11

## 2026-11-11 확인

| 검사 | 결과 |
| --- | --- |
| Supabase | 11/4 이후 사용이 없어 일시정지(DNS ENOTFOUND) → 대시보드에서 복구, 43초 뒤 응답. 데이터 그대로(국가 174, 엔티티 12, 종목 4, 시세 402, 관심 4). 무료 플랜은 7일 미사용 시 다시 정지됨 → 매일 배치가 돌면 해소 |
| DB 직접 접속 | 사용자가 DB 비밀번호 재설정 후 `.env.local` 값은 아직 이전 값 → 28P01(비밀번호 불일치). 갱신 필요 |
| GDELT dry-run | **처음으로 실제 기사 수집**: 46건(고유 42, 모두 영어). 한국어 쿼리 2개·JP 2개는 rate limit. 11/9 같은 회선(LG U+)에서는 단건도 429 → 네트워크 고정 문제가 아니라 GDELT 측 간헐 제한으로 판단 |
| KRX | 11/05, 11/10 일별시세 응답 정상(11/10 코스피 5239.13). 08:00 공개 시각은 여전히 미확인 |
| AI 제공처 | **Gemini 무료 등급으로 변경**(ADR 0001 개정; 학교 Claude 크레딧 요청 중, 승인되면 `AI_PROVIDER=anthropic`로 전환 가능). `GeminiProvider`(google-genai 3.1.0) 추가, 테스트 17개 먼저 작성 후 구현 |
| Gemini 실제 호출 | 단건 1.6초 응답. 실제 GDELT 기사 제목(엔비디아)으로 `/v1/analyze-article` 200, **validation passed**, 한국어 요약 생성, 삼성전자는 근거 부족으로 연결 안 함. 입력 2,215·출력 1,033 토큰 |
| 실제 뉴스 수집(live) | 로컬 AI 서비스(Gemini) + `pipeline --once --suppress-notifications`: 기사 32건 저장, 20건 분석 → 13건 성공, 7건 재시도 대기(그중 `NUMBER_NOT_IN_SOURCE` 등 검증 실패 포함), 피드 2건 생성. GDELT 쿼리 일부는 여전히 rate limit·fetch failed |
| 예측 기록 | `predictions` 표(마이그레이션 `20261111000000_predictions.sql`) 적용. DB 트리거 검사: 예측 칸 수정 거부·채점 칸 허용, `before_open`/`created_at`은 클라이언트 값 무시하고 DB 시계로 기록. `app/predict.py` + 테스트 18개(먼저 작성). **첫 실제 예측 저장: 2026-11-11 미국 SPY 46%·QQQ 45%(둘 다 하락), before_open=true, 뉴스 32건 참고.** 단 주가는 11/3까지 입력(갱신 중단 상태였음) |
| 시세 갱신 | 4종목 11/10까지 채움(KRX 5거래일, Alpha Vantage 100거래일 재조회) |
| 자동 실행 | `predictions.yml` 추가(07:20·21:30 KST, 갱신→채점→뉴스→예측, AI 서비스는 작업 안에서 실행), 뉴스 수집 15분 → 8시간 간격, `markets.yml`은 수동 전용. 저장소가 비공개라 Actions 무료 2,000분/월 한도 고려. **Secrets 미등록이라 아직 미실행** |
| 검사 묶음 | `services/ai` pytest 121개, `npm run test` 103개, `tsc --noEmit` 통과. 워크플로 YAML 문법 검사 통과 |
| **Actions 첫 실행** | Secrets 5개 등록 후 `Predictions` 수동 실행(US) **성공, 4분 31초**. DB 확인: 시세 16:15 갱신, **GitHub 러너에서 GDELT 33건 수집·28건 저장**(기사 총 60), 기존 미국 예측 2건 유지(재예측 무시). 단 AI 하루 토큰 상한 100,000에 도달(19건, 98,933토큰 — 재시도 포함 기사당 약 5천 토큰)해 새 기사 대부분이 분석 대기 → Gemini 무료 등급은 토큰 비용이 없으므로 워크플로·로컬 `AI_DAILY_TOKEN_BUDGET`을 600,000으로 상향(하루 기사 100건 상한은 유지). 유료 제공처로 바꾸면 100,000으로 되돌릴 것 |
| 디자인 이식 (globe-test) | 브랜치 `design/globe-test-port`. `Hyung37/globe-test`의 `web/` 시안(헤더·3단 홈·국가 카드·시장·종목 상세·관심)을 옮기고 시세 기능(`lib/quotes`, `/api/quotes/*`: 지수·환율·한국/미국 개별 종목·검색) 추가. 로그인은 Supabase 유지(그쪽 SQLite 로그인 미이식). 관심 국가·종목 = 새 `watchlist_items` 표+RLS(마이그레이션 `20261111120000_watchlist.sql`, **실제 DB 미적용**), 권한·규칙 테스트 먼저 작성. ADR 0003 3차 개정, DATA_SOURCES "화면 시세" 절 |
| 가상 콘텐츠 제거 | 화면에서 가상 기사·관계·시세·시연 알림 제거 → 시연 모드의 뉴스·피드·알림·AI 칸은 "준비 중". `fixtures/demo`는 단위 테스트·파이프라인 시험 실행용으로만 남김 |
| 키 이름 변경 | 증시 키를 제공처 이름으로 통일: `MARKET_API_KEY` → **`ALPHA_VANTAGE_API_KEY`** (KRX는 `KRX_API_KEY` 그대로). 코드·워크플로·문서 전부. 각자 `.env.local`과 GitHub Secrets 이름도 바꿔야 함 |
| 로그인·회원가입 | 아이디·비밀번호·생년월일·성별(남성/여성/알 수 없음). Supabase Auth 사용: 아이디 → 내부 주소 `아이디@users.globebrief.invalid`(메일 안 보냄), 계정은 `/api/auth/signup`이 service role로 생성(이메일 확인 생략) 후 바로 로그인. 생년월일·성별은 `profiles`(마이그레이션 `20261111130000_profile_signup.sql`, **실제 DB 미적용**), 사용자는 수정 불가. 만 나이는 저장 안 하고 계산. `/api/auth/{signup,login,logout,me}`, 같은 출처 JSON만. 규칙·권한 테스트 먼저 작성(`auth-rules.test.ts`, `grants.test.ts`) |
| 관심은 로그인 후 | 관심 국가·종목 ☆와 뉴스 알림 대상 모두 로그인 필요(로그인 전 ☆ → 로그인 화면). 시연 모드는 로그인이 없어 관심 설정 불가, 로그인·가입 양식은 보이되 제출 막힘. **Supabase 연결 상태에서 가입·로그인 실제 동작은 미확인**(이 PC에 Supabase 키 없음) |
| 원/달러 환율 수정 | 원인: Alpha Vantage 호출 기록(`data/av-usage.json`)을 쓸 때 `data/` 폴더가 없으면 실패 → 받은 응답까지 버리고 30분간 같은 오류 반복. `lib/quotes/us.mjs`에서 폴더를 먼저 만들도록 수정. 확인: 빈 폴더에서 실제 키로 USD/KRW 11/10 1,342.15(+0.15%), 실행 중 개발 서버(3001) `/api/quotes/item?id=FX:USDKRW` 정상(20거래일). Alpha Vantage 2회 사용 |
| 검사 (11/11 밤) | tsc·eslint 0 오류, vitest 121개, e2e 28개 통과 |
| 검사 (11/11 저녁) | tsc·eslint 0 오류, vitest 111개(PowerShell), e2e 26개(데스크톱·360px) 통과. 1440px·390px 스크린샷 확인. **실제 키로 화면 시세 확인은 미실시**(`.env.local` 없음) |
| 화면을 DATA_SOURCES.md에 맞춤 | ① 분석 전이라 GDELT 쿼리 국가로만 분류된 기사(`article_countries.source='source_query'`)에 "국가 임시 분류 (검색어 기준)" 칩 표시 ② 시세 제공처를 내부 ID(`krx`·`alphavantage`) 대신 "KRX Open API"·"Alpha Vantage"로 표시 ③ 시연 시장 데이터를 live 구성과 같게 4종목(코스피·코스닥·SPY·QQQ)으로 줄임. 일본(닛케이·도요타)과 개별 종목(삼성전자·SK하이닉스·현대차·엔비디아) 예시 시세 제거 → 시연에서도 일본은 "시장 데이터 미지원", 기사 상세에 종목 차트 없음(live와 동일). typecheck·lint, vitest 103개, `next build`, e2e 24개 통과. (vitest는 Git Bash에서 실행하면 `reading 'config'` 오류로 전부 실패 → PowerShell에서 실행) |
| **main에 합침 (11/13)** | `design/globe-test-port`를 `main`에 병합(그동안 브랜치에만 있어 `main` 실행 시 옛 화면이 보였음). 충돌은 이 파일뿐(양쪽 기록 모두 유지), 워크플로는 토큰 상한 600,000 + `ALPHA_VANTAGE_API_KEY` 둘 다 반영. 실수로 올라간 `data/` 시세 캐시는 추적 해제(`.gitignore`의 `/data/`). 병합 전 상태는 로컬 브랜치 `backup/main-before-merge-1113`. 검사: tsc·eslint 0 오류, vitest 121개(PowerShell), `next build`, e2e 28개 통과. **남은 일**: GitHub Secrets `MARKET_API_KEY` → `ALPHA_VANTAGE_API_KEY` 이름 변경(안 하면 자동 실행의 미국 시세 갱신 실패), 마이그레이션 2개 실제 DB 적용 |
| GitHub 설정 (11/14) | CI(병합 커밋 `64fa49a`) 통과. Secrets에 `ALPHA_VANTAGE_API_KEY` 추가 → `Market refresh` 수동 실행 **성공**(10/22~11/11 예약 실행 15회 실패는 Secrets 등록 전 기록). 예약 실행용 GitHub 토큰 `globebrief-scheduler` 발급(Fine-grained, 이 저장소 Actions 읽기·쓰기만, 2027-01-31 만료) → 저장소 주인 PC의 `.env.local` `GITHUB_DISPATCH_TOKEN`에 저장. **남은 일**: 토큰을 Supabase Vault에 넣고 Supabase 예약 → GitHub 실행 설정(팀원 작업, 코드 아직 저장소에 없음), 옛 `MARKET_API_KEY` Secret 삭제, 마이그레이션 2개 실제 DB 적용 |

---

# STATUS — 2026-11-04

> 11/4 작업을 쉽게 정리한 글과 직접 확인하는 방법: [작업정리_2026-11-04.md](작업정리_2026-11-04.md)

## 외부 서비스·키 현황 (11/4, 팀 공유용)

키 **값**은 여기에 쓰지 않는다. 키는 각자 PC의 `.env.local`·`services/ai/.env`에만 넣고(GitHub에 안 올라감), 팀원끼리는 개인 메시지로 전달한다. 칸 이름은 `.env.example`, `services/ai/.env.example` 참고.

| 서비스 | 용도 | 넣는 칸 | 상태 |
| --- | --- | --- | --- |
| Supabase | DB·로그인 | `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (+ 관리용 `SUPABASE_DB_URL`, `SUPABASE_DB_PASSWORD`) | ✅ **DB 표·권한·기본 데이터 생성 완료(11/4).** 로그인 → 관심 등록 → 새로고침 유지, 두 계정 분리 확인 |
| Alpha Vantage | 미국 주가 (SPY·QQQ) | `.env.local`: `ALPHA_VANTAGE_API_KEY` | ✅ 100일치 받아짐 (11/3 SPY 754.35, QQQ 685.28) |
| KRX Open API | 한국 지수 (코스피·코스닥) | `.env.local`: `KRX_API_KEY` | ✅ 받아짐 (11/3 코스피 5,648.79, 코스닥 704.39). 이용 기간 2027/02/03까지. **연결 코드 완성, 4종목 시세 DB 저장 완료(11/4)** |
| GDELT | 해외 뉴스 | 키 없음 | ❌ 요청 제한. 학교 네트워크 탓으로 추정 → 11/4 저녁 집 와이파이로 재시험 |
| AI (**Gemini 무료**, 11/11 결정) | 기사 요약·분석, 주가 예측 | `services/ai/.env`: `AI_API_KEY` (Google AI Studio 키), `AI_PROVIDER=gemini` | ⏸ 연결 코드 완성(11/11), **키 대기**. 지금은 꺼짐(`AI_MODE=off`). [ADR 0001](adr/0001-ai-provider.md) |

**다음 할 일**

| 언제 | 할 일 |
| --- | --- |
| 11/4 저녁 | GDELT 뉴스 재시험 (집 와이파이) |
| 11/5 아침 8시 이후 | KRX에 11/4 데이터가 올라왔는지 확인 → 예측 시간표 확정 |
| **11/6(금)까지** | AI 결정: 학교 크레딧 / Gemini 무료 / Claude Haiku 5달러 |
| **11/6(금)까지** | GDELT가 계속 안 되면 다른 뉴스 소스(RSS 등)로 교체 |

## 2026-11-04 외부 데이터 연결 확인 (기술 기록)

| 검사 | 결과 |
| --- | --- |
| `npm ci` + `npm run dev` (demo) | `/` 200, `/api/status` 200 (mode=demo). 화면은 눈으로 확인 전. `npm ci`가 취약점 17개(critical 1) 보고, Next.js 16.4.0 보안 업그레이드 권고 → 배포(12/8) 전 처리 필요 |
| Alpha Vantage (`markets:refresh --dry-run` + QQQ 단건) | SPY·QQQ 각 100거래일 응답, 마지막 2026-11-03. DB 저장 미검증 |
| KRX Open API (임시 스크립트) | 이용 승인 후 KOSPI·KOSDAQ 일별시세 200 응답. 승인 전 401. 어댑터 미구현. 상세 `docs/DATA_SOURCES.md` |
| GDELT (`pipeline --once --dry-run`) | **0건** (rate limit 2, fetch failed 3), curl 단건 429 |
| Supabase 키 | publishable 키로 `/auth/v1/settings` 200(이메일 로그인 켜짐), secret 키로 REST 조회 시 404 `PGRST205`(키 인정, 표 없음; 틀린 키는 401) |
| Supabase DB 구성 | 세션 풀러(`aws-0-ap-northeast-2`)로 직접 접속. 마이그레이션 3개(init·article_image·explicit_grants)를 한 트랜잭션으로 적용, seed 적용: 국가 174·엔티티 12·별칭 49·관계 0·종목 1(SPY, supported=false). 이 프로젝트는 예전 기본 권한(anon/authenticated에 전체 권한 자동 부여)이었음 → `20261104000000_explicit_grants.sql`이 전부 회수 후 필요한 것만 부여. 실제 권한 표(역할×테이블·함수)로 확인 |
| 권한 단위 테스트 | `tests/unit/grants.test.ts` 11개 추가(먼저 실패 확인 후 마이그레이션 작성). `npm run test` 89개 통과, `tsc --noEmit` 통과 |
| RLS·SC-05 (DB API) | 테스트 계정 A·B(Admin API로 이메일 확인된 상태로 생성, 자격 증명은 `.env.test.local`) 18개 검사 통과: B는 A의 관심 조회·수정·삭제 0건, A 명의 등록 403, user_id 변경 403, 팔로우 불가 대상 거부, 비로그인 개인 표 401, 작업 표·함수 403, my_feed 허용 |
| SC-05 (앱 API, live) | `/api/status` mode=live. 비로그인 `/api/me/interests` 401, B의 A 관심 PATCH 404·DELETE 204(무변경), 본문의 다른 user_id 무시(세션 사용자로 등록), 개인 응답 `private, no-store`. 피드·알림 조회 200 |
| 시세 4종목 DB 저장 | KRX 어댑터 추가(테스트 14개 먼저). 시드에 KOSPI·KOSDAQ·QQQ 추가, 4종목 `supported=true`(시드 재생성 시 국가 중심 좌표가 현재 `lib/countries`와 맞춰짐 — 기존 DB 값은 upsert 대상 아님). `markets:refresh` live: KOSPI·KOSDAQ 101, SPY·QQQ 100거래일, 마지막 2026-11-03. 재실행 후 총 402행 그대로(멱등). `/api/status` market_instruments=4, `/api/markets?country=KR` 최신 종가 표시. 한 종목이라도 실패하면 종료 코드 1(이전: 전부 실패일 때만). 워크플로 예약 08:20 KST 월–금, `KRX_API_KEY` Secret 추가 필요 |
| 검사 묶음 | `npm run test` 103개, `tsc --noEmit`, 변경 파일 eslint 통과 |
| 1주차 목표 (브라우저) | Playwright(headless Chromium)로 B 로그인 → `/feed` → `/interests`에서 엔비디아 등록 (1/10→2/10) → 새로고침 후 2/10 유지. 스크린샷 확인. Auth URL Configuration(Site URL·Redirect)은 미설정 — 회원가입 메일 쓸 때 필요 |
| AI | 키 대기 중(`AI_MODE=off`, 모델 설정 `claude-haiku-5-5`) |

---

# STATUS — 2026-10-14

**단계 판정: M0(UI 프로토타입) 완료. M1은 미완료** — 코드 경로는 구현했지만 실제 DB·AI 모델·시장 데이터 연결과 실제 기사 수집을 아직 검증하지 못했다 (외부 계정·키 필요). PRD §5.2 규칙대로 M1 완료로 보고하지 않는다.

## 실행해서 확인한 것 (이 세션)

| 검사 | 결과 |
| --- | --- |
| `npm run lint` / `npm run typecheck` | 통과 (0 오류) |
| `npm run test` (Vitest) | 74개 통과 |
| `npm run build` (Next.js 16.4) | 통과, 20개 라우트 |
| `npm run test:e2e` (Playwright, demo, 1440px·360px) | 22개 통과 (디자인 변경 후) |
| `services/ai` `python -m pytest` | 86개 통과 |
| AI 서비스 프로세스 smoke (AI_MODE=off) | /health 200, /ready 200, 잘못된 토큰 401, off 모드 503 `AI_DISABLED` |
| `npm run pipeline -- --once --dry-run --provider fixture` | 18건 계획 출력, DB·AI 호출 없음 |
| `npm run pipeline -- --once --dry-run` (GDELT 실제) | **기사 0건**: 5개 쿼리 rate-limit, 한국어 쿼리 1개 구문 오류 → 쿼리 수정함(재검증 필요) |
| `npm run markets:refresh -- --dry-run` | 키 없음으로 fetch 생략 |
| `npm run evaluate` | 실행됨. 합성 데이터라 평가기 동작 확인일 뿐 (EVALUATION.md) |
| 브라우저 수동 확인 | 지구본 렌더·국가 선택·패널·상세·피드·알림·모바일 레이아웃 스크린샷 확인, 콘솔 오류 0 |

## 디자인 변경 (2026-10-14, 사용자 시안)

라이트 테마·전면 지구본·국가 카드·헤더 통합 검색으로 UI 전면 교체 (`docs/adr/0003-light-design.md`). 검증: lint·typecheck 0 오류, 단위 74개, E2E 22개(데스크톱·360px) 통과, 1586px·360px 스크린샷 확인. `articles.image_url` 마이그레이션(`20261015000000_article_image.sql`) 추가 — 실제 DB 미적용.

## 디자인 변경 2차 (2026-10-14): 우주 배경 전체 화면

전체 화면 우주+실사 지구, 왼쪽 분야 레일, 오른쪽 도킹 패널, 나라 크기별 줌, 고품질 텍스처 (`docs/adr/0003-light-design.md` 개정). 검증: lint·typecheck 0 오류, 단위 78개, E2E 24개 통과(연속 3회; 수정 직후 1회 실행에서 3건 실패 후 재현 안 됨), 1586px·360px 스크린샷으로 한국·일본·미국·러시아·룩셈부르크 줌 확인. 헤드리스 소프트웨어 WebGL에서는 4K 텍스처 렌더링이 느려 스크린샷 시간이 길었음 — 실제 GPU 환경 성능은 별도 측정 필요. 구름 텍스처 라이선스 확인 필요.

## 티켓 진행

| 티켓 | 상태 | 비고 |
| --- | --- | --- |
| T00 점검 | 부분 | 저장소 없음 확인 → 신규 생성. GDELT 접근 시도(제한됨), AI·시장·DB 계정 없음. ADR 0001/0002, DATA_SOURCES 작성 |
| T01 기반 | 완료 | 환경 계약, 공통 타입, repository 경계, demo fixtures, 스크립트 |
| T02 지구본 | 완료 | FR-01/02/12, SC-01. WebGL 실패 대체·키보드 검색·URL 상태·요청 경합 방지 E2E |
| T03 DB·Auth·관심 | 코드 완료 / 미검증 | 마이그레이션·RLS·API·로그인 UI. 실제 Supabase 적용과 A/B 두 계정 검사 필요 |
| T04 실제 뉴스 | 코드 완료 / 미검증 | GDELT 어댑터·수집·중복·cursor. 실제 샘플 미확보 |
| T05 AI 요약·번역 | 코드 완료 / 미검증 | FastAPI·검증·프롬프트. 실제 모델 1건 호출 필요 |
| T06 관련성 | 규칙·검증 완료 / 실제 품질 미검증 | 직접·간접·근거 부족, 그룹/기업 구분은 fixture·테스트로만 확인 |
| T07 피드·알림 | demo 완료 / live 미검증 | 규칙 단위테스트 + demo E2E. `apply_delivery` SQL은 실제 DB에서 미실행 |
| T08 시장 | demo 완료 / live 미검증 | 그래프·기사 시점·휴장일·범위 밖 처리. 실제 1종 연결 필요 |
| T09 사건 묶음 | 규칙 완료 | 높은 확신만 묶음, 새 사실만 알림, 등록 이전 사실의 반복 보도 억제 |
| T10 배포 | 미착수 | Vercel·Render·Supabase 계정 필요. workflow 파일만 작성 |
| T11 평가 | 도구만 | 실제 기사 100~150건 라벨링 필요 |
| T12 M2 | 미착수 | |

## 사용자가 해야 할 일 (M1 진행에 필요)

1. **Supabase 프로젝트** 생성 → `supabase/migrations/*.sql`, `supabase/seed.sql` 적용 → 테스트 계정 2개.
2. **Anthropic API 키** (서비스 호출용, Claude Code 구독과 별개) → `services/ai` 환경변수. 기본 모델 `claude-sonnet-5-5`.
3. **Alpha Vantage 키** → SPY 응답 확인 후 `instruments.supported=true`.
4. GDELT 접근을 다른 네트워크/시간에 재확인 (또는 승인된 RSS/뉴스 API 결정).
5. **승인된 관계 자료**를 출처·확인일과 함께 `entity_relations`에 입력 (현재 live 관계 0건 → live 간접 연결은 생성되지 않음. 의도된 동작).
6. 실제 사건 카탈로그(event 엔티티) 정의 — 가상 사건은 시드에서 제외했다.
7. 배포 대상(Vercel/Render) 계정과 GitHub 저장소·Secrets.

## 알려진 한계·결정

- demo 알림 시뮬레이션 기사(4건)는 기사 상세·피드·알림에는 나오지만 국가별 뉴스 목록에는 나오지 않는다 (서버 목록은 고정 fixture).
- 숫자 검증은 엄격하다: "1.2 billion" → "12억" 같은 단위 변환도 실패로 처리 (프롬프트가 원문 숫자 유지를 요구). 실제 모델로 실패율 측정 필요.
- 관계의 지역·제품 범위(scope) 적합성은 자동 검사하지 않고 프롬프트에 맡긴다. 2-hop 경로 제한도 프롬프트 수준.
- AI 서비스의 토큰 예산 카운터는 프로세스 메모리. 권위 있는 예산은 DB `reserve_usage`.
- UI 메뉴는 한국어 고정, 기사 콘텐츠만 ko/en 전환.
- live 뉴스 목록 정렬은 `first_seen_at` 기준 (GDELT는 발행 시각을 주지 않아 null로 저장).
- `articles.category`, `countries`/`entities`의 표시 이름 열 등 TRD 표에 없는 열을 추가했다 (분야 필터·다국어 표시용).

## 다음 작업

T03 실제 Supabase 적용 → T05 실제 모델 1건 → T04 실제 기사 수집 → T07 두 계정 E2E → T08 SPY 1종 → T10 배포.
