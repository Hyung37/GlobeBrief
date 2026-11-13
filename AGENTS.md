# AGENTS.md — GlobeBrief 공통 작업 지침

모든 AI 코딩 도구(Claude Code, Codex 등)와 사람이 공통으로 따른다.

## 먼저 읽기
- 요구사항: `기획자료/GlobeBrief_기획서_PRD.md` (무엇·왜), 구현: `기획자료/GlobeBrief_구현계획서_TRD.md` (어떻게)
- 현재 상태·다음 작업: `docs/STATUS.md`, 티켓 매핑: `docs/tickets/README.md`
- AI 계약: `docs/contracts/ai-analyze-article.md` (Python `services/ai/app/schemas.py` ↔ TS `lib/contracts/ai.ts`가 같은 형태)

## 원칙
1. **실제/시연 구분.** demo 데이터는 `fixtures/demo`에만 있고 화면에 항상 "시연 데이터"로 표시한다. live 실패 시 demo로 자동 전환하거나 가짜 값으로 채우지 않는다.
2. **출처·근거.** 요약·관련성은 기사 인용(code point 오프셋)과 승인된 관계 자료 ID로 뒷받침한다. 간접 연결은 기사 근거 + 관계 자료가 모두 있어야 한다. 합성(synthetic) 관계는 live 알림에 쓰지 않는다.
3. **비밀은 서버에.** `SUPABASE_SERVICE_ROLE_KEY`, `AI_*`, `ALPHA_VANTAGE_API_KEY`·`KRX_API_KEY`(증시 데이터)는 서버(Worker·API 라우트)/AI 서비스 전용. 브라우저에는 `NEXT_PUBLIC_*`만. 키를 코드·문서·로그에 쓰지 않는다.
4. **사용자 데이터 소유권.** 사용자 ID는 세션에서만 얻는다(요청 본문 X). RLS + API 인증 둘 다 적용.
5. **핵심 규칙은 테스트 먼저.** 관련성 검증(`lib/pipeline/validate.ts`), 피드·알림(`delivery.ts`), 사건 묶음(`cluster.ts`), 권한, 중복 처리 변경 시 `tests/unit`부터 수정한다.
6. **작은 티켓 단위.** 동작하는 작은 기능으로 구현·검증하고 `docs/STATUS.md`에 기록한다.
7. **실행 근거로 보고.** 실행하지 않은 테스트·배포·API 연결을 완료라고 쓰지 않는다.

## 명령
```bash
npm run dev | lint | typecheck | test | build | test:e2e
npm run pipeline -- --once --dry-run [--provider fixture]
npm run markets:refresh -- --dry-run
npm run evaluate -- --dataset fixtures/evaluation.jsonl
cd services/ai && python -m pytest
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
