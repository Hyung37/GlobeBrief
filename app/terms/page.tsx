import type { Metadata } from "next";
import Link from "next/link";
import { Clause, LegalPage, ul } from "@/components/shared/LegalPage";
import { MIN_SIGNUP_AGE } from "@/lib/auth/rules";
import { POLICY_VERSION } from "@/lib/legal/policy";

export const metadata: Metadata = { title: "이용약관 · GlobeBrief" };

export default function TermsPage() {
  return (
    <LegalPage title="이용약관">
      <Clause title="제1조 (목적)">
        <p>이 약관은 GlobeBrief(이하 “서비스”)를 이용하는 조건과 절차, 이용자와 운영자의 권리·의무를 정합니다.</p>
      </Clause>

      <Clause title="제2조 (서비스 내용)">
        <ul className={ul}>
          <li>지구본으로 세계 뉴스를 찾아보고, AI가 만든 요약·제목 번역·관련성 설명을 근거와 함께 보여 줍니다.</li>
          <li>한국·미국 증시 지수·종목과 환율의 일별 시세, 지진·위성·비행기 위치 등 공개 자료를 보여 줍니다.</li>
          <li>회원은 관심 국가·종목·대상을 저장하고 관심 피드와 알림을 받을 수 있습니다.</li>
          <li>서비스는 학교 수업 프로젝트로 운영하는 <b>무료·비영리</b> 서비스입니다. 이용료를 받지 않고 광고를 싣지 않습니다.</li>
        </ul>
      </Clause>

      <Clause title="제3조 (회원 가입과 계정)">
        <ul className={ul}>
          <li>만 {MIN_SIGNUP_AGE}세 이상이면 이 약관과 <Link href="/privacy" className="text-accent underline">개인정보 처리방침</Link>에 동의하고 가입할 수 있습니다.</li>
          <li>회원은 자기 아이디·비밀번호를 관리할 책임이 있으며, 다른 사람에게 계정을 넘기거나 빌려주면 안 됩니다.</li>
          <li>회원은 언제든 설정 화면의 ‘회원 탈퇴’로 탈퇴할 수 있고, 탈퇴하면 회원 정보는 즉시 삭제됩니다.</li>
        </ul>
      </Clause>

      <Clause title="제4조 (AI 결과와 정보의 한계)">
        <ul className={ul}>
          <li>AI 요약·번역·관련성 설명은 자동으로 만든 것이라 틀리거나 빠진 내용이 있을 수 있습니다. 기사 속 주장은 서비스가 사실로 확인한 것이 아닙니다. 중요한 내용은 원문 기사로 확인해 주세요.</li>
          <li>시세·환율은 제공처의 일별 자료라 실시간이 아니며 늦거나 비어 있을 수 있습니다. 지구본 레이어 자료도 제공처 사정에 따라 늦거나 빠질 수 있습니다.</li>
          <li>
            서비스의 시장 정보와 실험적 예측은 <b>투자 권유나 투자 자문이 아닙니다.</b> 뉴스와 가격 변동이 같은 시기에 있었다고 해서 인과관계를 뜻하지 않으며, 투자 판단과 그 결과의 책임은 이용자에게 있습니다.
          </li>
          <li>‘시연 데이터’로 표시된 내용은 기능을 보여 주기 위한 가상의 자료입니다.</li>
        </ul>
      </Clause>

      <Clause title="제5조 (저작권)">
        <ul className={ul}>
          <li>기사의 저작권은 각 언론사에 있습니다. 서비스는 기사 제목·원문 링크·짧은 인용과 AI가 새로 쓴 요약만 보여 주며, 기사 전문은 원문 링크로 언론사 사이트에서 읽을 수 있습니다.</li>
          <li>지도·사진·시세 등 외부 자료와 오픈소스의 출처와 라이선스는 <Link href="/credits" className="text-accent underline">자료 출처·오픈소스</Link>에 밝힙니다.</li>
          <li>이용자는 서비스 화면의 기사 정보를 언론사·자료 제공처의 허락 없이 상업적으로 복제·배포하면 안 됩니다.</li>
        </ul>
      </Clause>

      <Clause title="제6조 (금지 행위)">
        <ul className={ul}>
          <li>다른 사람의 계정을 쓰거나 다른 사람의 정보를 도용하는 행위</li>
          <li>자동화된 프로그램으로 서비스를 대량 수집하거나, 서버에 과도한 부하를 주거나, 보안 장치를 우회하는 행위</li>
          <li>서비스를 법령이나 공공질서에 어긋나는 목적으로 쓰는 행위</li>
        </ul>
        <p>위 행위가 확인되면 운영자는 해당 계정의 이용을 제한할 수 있습니다.</p>
      </Clause>

      <Clause title="제7조 (서비스 변경과 중단)">
        <p>서비스는 수업 일정, 외부 자료 제공처의 사정, 점검 등에 따라 기능이 바뀌거나 중단될 수 있습니다. 서비스를 종료할 때는 미리 화면으로 알리고 회원 정보를 파기합니다.</p>
      </Clause>

      <Clause title="제8조 (책임의 제한)">
        <p>
          서비스는 무료로 제공되며, 운영자는 고의 또는 중대한 과실이 없는 한 외부 자료의 오류·지연, AI 결과의 부정확성, 서비스 중단으로 생긴 손해에 책임을 지지 않습니다. 다만 관련 법령이 달리 정한 경우에는 그에 따릅니다.
        </p>
      </Clause>

      <Clause title="제9조 (약관 변경과 준거법)">
        <p>약관을 바꾸면 시행 7일 전부터 서비스 화면으로 알립니다. 이 약관은 대한민국 법률에 따르며, {POLICY_VERSION}부터 적용됩니다.</p>
      </Clause>
    </LegalPage>
  );
}
