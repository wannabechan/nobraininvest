import { z } from "zod";
import { resetPassword } from "@/lib/auth/service";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/http";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string(),
  proofType: z.enum(["CURRENT_PASSWORD", "RECOVERY_CODE", "ADMIN_TOKEN"]),
  proof: z.string(),
  newPassword: z.string(),
  confirmPassword: z.string(),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = schema.parse(await readJson(request));
    const recoveryCodesOnce = await resetPassword({ ...body, request });
    return json({ recoveryCodesOnce, message: "비밀번호가 변경되었습니다. 다시 로그인해 주세요." });
  } catch (error) {
    return errorResponse(error);
  }
}
