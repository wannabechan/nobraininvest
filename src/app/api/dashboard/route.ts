import { currentUser } from "@/lib/auth/service";
import { AppError } from "@/lib/errors";
import { errorResponse, json } from "@/lib/http";
import { loadDashboard } from "@/lib/portfolio/service";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
    return json(await loadDashboard(user.id, user.email));
  } catch (error) {
    return errorResponse(error);
  }
}
