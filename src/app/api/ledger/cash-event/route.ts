import { currentUser } from "@/lib/auth/service";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/http";
import { recordCashEvent } from "@/lib/portfolio/service";

export const runtime = "nodejs";

async function actor() {
  const user = await currentUser();
  if (!user) throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
  return user;
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await actor();
    return json(await recordCashEvent(user.id, await readJson(request)));
  } catch (error) {
    return errorResponse(error);
  }
}
