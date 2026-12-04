import { connection } from "next/server";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/service";
import { Shell } from "@/components/shell";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  await connection();
  let user: Awaited<ReturnType<typeof currentUser>> = null;
  let databaseFailed = false;
  try {
    user = await currentUser();
  } catch {
    databaseFailed = true;
  }
  if (databaseFailed) {
    return (
      <main className="mx-auto max-w-lg px-4 py-16">
        <h1 className="text-2xl font-semibold text-navy">데이터베이스 연결이 필요합니다</h1>
        <p className="mt-3 text-sm leading-6 text-muted">Vercel 환경변수 DATABASE_URL을 설정하고 마이그레이션을 적용한 뒤 다시 배포해 주세요. 계좌 숫자는 표시하지 않습니다.</p>
      </main>
    );
  }
  if (!user) redirect("/login");
  return <Shell email={user.email}>{children}</Shell>;
}
