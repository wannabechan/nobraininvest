import { currentUser } from "@/lib/auth/service";
import { AppError } from "@/lib/errors";
import { errorResponse } from "@/lib/http";
import { exportCsv, portfolioFor } from "@/lib/portfolio/service";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
    const portfolio = await portfolioFor(user.id);
    if (!portfolio) throw new AppError("CONFIG_ERROR", "내보낼 계좌가 없습니다.", 404);
    const body = await exportCsv(user.id, portfolio.id);
    return new Response(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=\"nobrain-invest.csv\"",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
