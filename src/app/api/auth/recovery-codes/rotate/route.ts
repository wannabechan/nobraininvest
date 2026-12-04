import { z } from "zod";
import { currentUser, rotateRecoveryCodes } from "@/lib/auth/service";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/http";
import { AppError } from "@/lib/errors";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await currentUser();
    if (!user) throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
    const body = z.object({ currentPassword: z.string() }).parse(await readJson(request));
    const recoveryCodesOnce = await rotateRecoveryCodes({
      userId: user.id,
      email: user.email,
      currentPassword: body.currentPassword,
      request,
    });
    return json({ recoveryCodesOnce });
  } catch (error) {
    return errorResponse(error);
  }
}
