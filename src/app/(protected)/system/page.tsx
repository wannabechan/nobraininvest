import { desc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { adminTokenStatus } from "@/lib/auth/admin-token";
import { currentUser } from "@/lib/auth/service";
import { getDb } from "@/lib/db";
import { auditEvents, jobRuns } from "@/lib/db/schema";
import { calendarConnection, fxConnection, marketConnection } from "@/lib/market-data/status";

export default async function SystemPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const db = getDb();
  const [jobs, audits] = await Promise.all([
    db.select().from(jobRuns).orderBy(desc(jobRuns.startedAt)).limit(10),
    db.select().from(auditEvents).orderBy(desc(auditEvents.createdAt)).limit(15),
  ]);
  const market = marketConnection();
  const fx = fxConnection();
  const calendar = calendarConnection();
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold text-navy">시스템</h1>
      <ul className="space-y-2 rounded-3xl border border-line bg-card p-5 text-sm leading-6">
        <li>관리자 비밀번호: {adminTokenStatus() === "configured" ? "설정됨" : "관리자 비밀번호 설정 필요"}</li>
        <li>{market.message}</li>
        <li>{fx.message}</li>
        <li>{calendar.message}</li>
        <li>비밀번호 변경 시각: {user.passwordChangedAt ? user.passwordChangedAt.toISOString() : "없음"}</li>
      </ul>
      <section>
        <h2 className="font-semibold">작업</h2>
        <ul className="mt-2 space-y-2 text-sm">{jobs.length === 0 ? <li className="text-muted">실행 기록이 없습니다.</li> : jobs.map((job) => <li key={job.id}>{job.jobKey} · {job.status} · {job.detail}</li>)}</ul>
      </section>
      <section>
        <h2 className="font-semibold">감사 로그</h2>
        <ul className="mt-2 space-y-2 text-sm">{audits.map((event) => <li key={event.id}>{event.createdAt.toISOString()} {event.action} {event.result}</li>)}</ul>
      </section>
    </div>
  );
}
