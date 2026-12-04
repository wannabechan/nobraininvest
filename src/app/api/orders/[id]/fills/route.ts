import { currentUser } from "@/lib/auth/service";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/http";
import { recordFill } from "@/lib/portfolio/service";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const user = await currentUser();
    if (!user) throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
    const { id } = await context.params;
    return json(await recordFill(user.id, id, await readJson(request)));
  } catch (error) {
    return errorResponse(error);
  }
}
