import type { Metadata } from "next";
import Link from "next/link";
import { Clause, LegalPage, Table, ul } from "@/components/shared/LegalPage";
import { MIN_SIGNUP_AGE } from "@/lib/auth/rules";
import { ACCOUNT_REQUEST_KEEP_DAYS } from "@/lib/auth/account-request";
import { operatorInfo, POLICY_VERSION } from "@/lib/legal/policy";

export const metadata: Metadata = { title: "개인정보 처리방침 · GlobeBrief" };

// 개인정보 보호법 제30조(처리방침 공개). 실제 처리와 다르면 안 된다 — 수집 항목·저장 위치를 바꾸면 이 문서와 POLICY_VERSION도 고친다.
export default function PrivacyPage() {
  const op = operatorInfo();
  const missing = [!op.name && "운영자", !op.contact && "연락처", !op.dataRegion && "데이터 저장 지역"].filter(Boolean);
  return (
    <LegalPage title="개인정보 처리방침">
      {missing.length > 0 && (
        <p role="note" className="rounded-xl bg-warn-soft px-4 py-3 text-xs font-semibold text-warn">
          운영자 정보 미입력: {missing.join(", ")}. 배포 환경 변수 NEXT_PUBLIC_OPERATOR_NAME · NEXT_PUBLIC_PRIVACY_CONTACT · NEXT_PUBLIC_SUPABASE_REGION을 넣어 주세요.
        </p>
      )}
      <p>
        GlobeBrief(이하 “서비스”)는 학교 수업 프로젝트로 운영하는 무료·비영리 서비스입니다. 서비스는 「개인정보 보호법」에 따라 이용자의 개인정보를 보호하고, 관련 고충을 신속히 처리하기 위해 다음과 같이 처리방침을 둡니다.
        서비스는 관리자가 승인한 수업 관계자만 회원으로 받으며, 로그인하지 않고 둘러보기만 하면 회원 정보를 받지 않습니다.
      </p>

      <Clause title="1. 처리하는 개인정보와 목적">
        <Table
          head={["구분", "항목", "목적"]}
          rows={[
            ["필수 (가입 시)", "아이디, 비밀번호", "회원 식별·로그인. 비밀번호는 인증 서비스(Supabase Auth)가 단방향 암호화해 보관하며 운영자도 원문을 알 수 없습니다."],
            ["필수 (가입 시)", "학교 이메일, 이름, 학번", "수업 관계자인지 확인해 가입을 승인하기 위함. 인증 서비스(Supabase Auth)의 계정 정보에 저장하며, 관리자(운영자)만 열람하고 다른 회원에게 보이지 않습니다. 인증 메일은 보내지 않습니다."],
            ["선택 (가입 시)", "생년월일, 성별", "내 정보에 나이·성별 표시. 동의하지 않아도 가입할 수 있습니다."],
            ["이용 중 생성", "관심 국가·종목·대상, 관심 피드·알림 기록(읽음 여부), 표시 언어·시간대, 가입 동의 기록(약관 버전·시각)", "관심 설정 저장, 맞춤 피드·알림 제공, 동의 사실 확인"],
            [
              "요청 시 (아이디·비밀번호 찾기)",
              `이름, 학번, 학교 이메일, 찾는 항목(아이디·비밀번호), 접수·처리 시각`,
              `본인 확인 후 아이디·임시 비밀번호 안내. 관리자(운영자)만 열람하며, 안내는 가입한 학교 이메일로만 보냅니다. 접수 ${ACCOUNT_REQUEST_KEEP_DAYS}일 뒤 삭제합니다.`,
            ],
            ["자동 생성", "로그인 세션 쿠키, 접속 기록(IP 주소·접속 시각·브라우저 정보), 로그인 실패 횟수·계정 잠긴 시각, 임시 비밀번호 사용 여부", "로그인 유지, 보안·장애 대응(비밀번호를 3번 틀리면 계정 잠금, 가입 신청·찾기 요청 횟수 제한, 임시 비밀번호 변경 안내). 접속 기록은 아래 위탁 업체가 자체 정책에 따라 보관하고, 로그인 실패 기록은 로그인에 성공하거나 관리자가 비밀번호를 재설정하면 지웁니다. 임시 비밀번호 표시는 본인이 비밀번호를 바꾸면 지웁니다."],
          ]}
        />
        <p className="text-xs text-muted">지구본 레이어를 켜고 끈 상태와 고른 표시 언어는 이용자의 브라우저에도 저장하며, 이 브라우저 저장 값은 서버로 보내지 않습니다. 광고·분석용 쿠키는 쓰지 않습니다.</p>
      </Clause>

      <Clause title="2. 보유 기간과 파기">
        <ul className={ul}>
          <li>회원 정보와 이용 중 생성된 정보는 <b>회원 탈퇴 시 즉시 삭제</b>합니다. 관리자가 가입 신청을 거절하면 신청 정보도 즉시 삭제합니다. 법령에 따라 따로 보관하는 정보는 없습니다.</li>
          <li>아이디·비밀번호 찾기 요청은 처리 여부와 관계없이 <b>접수 {ACCOUNT_REQUEST_KEEP_DAYS}일 뒤 자동 삭제</b>하며, 요청과 일치한 계정이 탈퇴하면 그 요청도 함께 삭제합니다.</li>
          <li>탈퇴는 설정 화면의 ‘회원 탈퇴’에서 할 수 있으며, 데이터베이스에서 복구할 수 없게 지웁니다. 위탁 업체의 백업에 남은 사본은 그 업체의 백업 보관 주기가 지나면 지워집니다.</li>
          <li>서비스를 종료하면 종료 전에 알리고 모든 회원 정보를 파기합니다.</li>
        </ul>
      </Clause>

      <Clause title="3. 제3자 제공">
        <p>이용자의 개인정보를 제3자에게 제공하지 않습니다. 다만 법령에 특별한 규정이 있는 경우는 예외입니다.</p>
      </Clause>

      <Clause title="4. 처리 위탁과 국외 이전">
        <p>서비스 운영을 위해 아래 업체에 처리를 맡기며, 이 과정에서 개인정보가 국외에서 처리될 수 있습니다.</p>
        <Table
          head={["받는 자", "국가 (저장 위치)", "항목", "목적", "보유 기간"]}
          rows={[
            ["Supabase, Inc.", `미국 법인 · 저장 위치: ${op.dataRegion ?? "(미입력)"}`, "1번의 회원·이용 정보 전체", "회원 인증, 데이터베이스", "탈퇴 시까지"],
            ["Vercel Inc.", "미국 (전 세계 전송망)", "접속 기록, 세션 쿠키가 담긴 요청", "웹사이트 호스팅", "Vercel 정책에 따름"],
          ]}
        />
        <ul className={ul}>
          <li>이전 시기·방법: 서비스를 이용할 때마다 암호화된 네트워크(HTTPS)로 전송합니다.</li>
          <li>국외 이전을 원하지 않으면 가입하지 않거나 탈퇴할 수 있습니다. 이 경우 로그인이 필요한 기능(관심 설정·피드·알림)은 쓸 수 없습니다.</li>
          <li>뉴스 요약·번역에 쓰는 AI 서비스(Anthropic, Google)와 지구본 레이어 자료 제공처(USGS, CelesTrak, OpenSky, UCDP 등)에는 회원의 개인정보를 보내지 않습니다.</li>
        </ul>
      </Clause>

      <Clause title={`5. 만 ${MIN_SIGNUP_AGE}세 미만 아동`}>
        <p>만 {MIN_SIGNUP_AGE}세 미만은 가입할 수 없습니다. 가입할 때 만 {MIN_SIGNUP_AGE}세 이상임을 확인하며, 생년월일을 입력한 경우 만 {MIN_SIGNUP_AGE}세 미만이면 가입을 막습니다.</p>
      </Clause>

      <Clause title="6. 이용자의 권리와 행사 방법">
        <ul className={ul}>
          <li>열람: 로그인 후 화면 위쪽의 내 정보에서 아이디·생년월일·나이·성별을 볼 수 있습니다.</li>
          <li>정정: 표시 언어·시간대는 설정 화면에서 바꿀 수 있습니다. 가입 정보 정정은 아래 연락처로 요청해 주세요.</li>
          <li>삭제(탈퇴)·처리 정지: 설정 화면의 ‘회원 탈퇴’로 바로 할 수 있고, 아래 연락처로도 요청할 수 있습니다(승인 대기 중인 신청 철회 포함). 법정대리인이나 위임받은 사람도 요청할 수 있습니다.</li>
          <li>동의 철회: 회원 탈퇴로 철회할 수 있습니다.</li>
        </ul>
      </Clause>

      <Clause title="7. 안전성 확보 조치">
        <ul className={ul}>
          <li>비밀번호 단방향 암호화, 모든 통신 HTTPS 암호화</li>
          <li>데이터베이스 행 단위 보안(RLS): 로그인한 본인의 정보만 읽고 바꿀 수 있습니다.</li>
          <li>관리용 키는 서버에만 두고 브라우저·코드 저장소에 넣지 않으며, 접근 권한을 운영자로 최소화합니다.</li>
        </ul>
      </Clause>

      <Clause title="8. 쿠키">
        <p>로그인 상태를 유지하는 세션 쿠키와, 오래 쓰지 않으면 자동으로 로그아웃하기 위해 마지막 사용 시각을 담은 쿠키만 씁니다. 기본은 브라우저를 닫거나 12시간 동안 쓰지 않으면 로그아웃되고, 로그인할 때 &lsquo;로그인 상태 유지&rsquo;를 고르면 30일 동안 쓰지 않을 때 로그아웃됩니다(관리자 계정은 8시간). 브라우저 설정에서 쿠키를 막을 수 있지만, 그러면 로그인이 필요한 기능을 쓸 수 없습니다.</p>
      </Clause>

      <Clause title="9. 개인정보 보호책임자">
        <Table head={["구분", "내용"]} rows={[["보호책임자", op.name ?? "(미입력)"], ["연락처", op.contact ?? "(미입력)"]]} />
      </Clause>

      <Clause title="10. 권익 침해 구제">
        <p>개인정보 침해에 대한 상담·신고는 아래 기관에 할 수 있습니다.</p>
        <ul className={ul}>
          <li>개인정보침해 신고센터 (privacy.kisa.or.kr / 국번 없이 118)</li>
          <li>개인정보 분쟁조정위원회 (www.kopico.go.kr / 1833-6972)</li>
          <li>대검찰청 (www.spo.go.kr / 국번 없이 1301)</li>
          <li>경찰청 (ecrm.police.go.kr / 국번 없이 182)</li>
        </ul>
      </Clause>

      <Clause title="11. 처리방침 변경">
        <p>
          이 처리방침은 {POLICY_VERSION}부터 적용됩니다. 내용을 바꾸면 시행 7일 전부터 서비스 화면으로 알립니다. 관련 문서: <Link href="/terms" className="text-accent underline">이용약관</Link>
        </p>
      </Clause>
    </LegalPage>
  );
}
