import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/service";
import { SettingsForms } from "@/components/settings-forms";
import { portfolioFor } from "@/lib/portfolio/service";
import { strategyConfig } from "@/lib/strategy/config";

export default async function SettingsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const portfolio = await portfolioFor(user.id);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-navy">설정</h1>
        <p className="mt-2 text-sm text-muted">전략 {strategyConfig.strategySetVersion} / 실행 {strategyConfig.scheduleVersion} {strategyConfig.executionWeekday} {strategyConfig.executionStart}. 규칙은 화면에서 바꾸지 않습니다.</p>
      </div>
      <SettingsForms portfolioId={portfolio?.id ?? null} />
    </div>
  );
}
