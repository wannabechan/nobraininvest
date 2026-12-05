import { z } from "zod";
import { setupPassword } from "@/lib/auth/service";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/http";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string(),
  adminToken: z.string(),
  newPassword: z.string(),
  confirmPassword: z.string(),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = schema.parse(await readJson(request));
    await setupPassword({ ...body, request });
    return json({ message: "비밀번호가 설정되었습니다. 로그인해 주세요." });
  } catch (error) {
    return errorResponse(error);
  }
}
