import { currentUser } from "@/lib/auth/service";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/http";
import { initializePortfolio } from "@/lib/portfolio/service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await currentUser();
    if (!user) throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
    return json(await initializePortfolio(user.id, await readJson(request)));
  } catch (error) {
    return errorResponse(error);
  }
}
