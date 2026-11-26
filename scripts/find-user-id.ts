// 관리자로 지정할 계정의 고유 ID 찾기: npm run admin:user-id -- <아이디>
// .env.local의 NEXT_PUBLIC_SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY로 계정 목록을 읽는다(내 컴퓨터에서만, 서버 키는 출력하지 않음).
// 찾은 ID를 .env.local과 배포 환경의 ADMIN_USER_IDS에 넣는다 (쉼표로 여러 개). docs/RUNBOOK.md 5-1.
import { createClient } from "@supabase/supabase-js";
import { loginEmail } from "../lib/auth/rules";
import { memberStatusOf } from "../lib/auth/member";

async function main() {
  const username = process.argv[2]?.trim().toLowerCase();
  if (!username) throw new Error("사용법: npm run admin:user-id -- <아이디>");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error(".env.local에 NEXT_PUBLIC_SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY가 필요합니다.");
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const email = loginEmail(username);
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`계정 목록을 읽지 못했습니다: ${error.message}`);
    const u = data.users.find((x) => x.email?.toLowerCase() === email);
    if (u) {
      console.log(`아이디: ${username}`);
      console.log(`계정 ID: ${u.id}`);
      console.log(`승인 상태: ${memberStatusOf(u)}`);
      console.log(`\n.env.local과 배포 환경에 넣기: ADMIN_USER_IDS=${u.id}`);
      return;
    }
    if (data.users.length < 1000) break;
  }
  throw new Error(`"${username}" 아이디의 계정이 없습니다. 먼저 그 아이디로 가입(또는 기존 테스터 계정 확인)하세요.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
