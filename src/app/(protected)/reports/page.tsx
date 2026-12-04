import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/service";
import { loadDashboard } from "@/lib/portfolio/service";

export default async function ReportsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const data = await loadDashboard(user.id, user.email);
  const report = (data.portfolio?.report ?? ["계좌가 없습니다. 시장 뉴스는 만들지 않습니다."]) as string[];
  return (
    <div>
      <h1 className="text-2xl font-semibold text-navy">오늘의 리포트</h1>
      <p className="mt-2 text-sm text-muted">템플릿으로 만든 사실 요약입니다. 없는 시세나 뉴스는 적지 않습니다.</p>
      <ul className="mt-4 space-y-2 rounded-3xl border border-line bg-card p-5 text-sm leading-6">
        {report.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </div>
  );
}
