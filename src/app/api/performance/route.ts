import { currentUser } from "@/lib/auth/service";
import { AppError } from "@/lib/errors";
import { errorResponse, json } from "@/lib/http";
import { loadDashboard } from "@/lib/portfolio/service";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
    const dashboard = await loadDashboard(user.id, user.email);
    const portfolio = dashboard.portfolio;
    return json({
      totalUsd: portfolio?.totalUsd ?? null,
      totalReturn: portfolio?.totalReturn ?? null,
      totalReturnLabel: portfolio?.totalReturnLabel ?? null,
      amountProfitUsd: portfolio?.amountProfitUsd ?? null,
      note: portfolio?.totalUsd == null ? "가격이 없으면 수익률을 계산하지 않습니다." : portfolio.totalReturnLabel,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
