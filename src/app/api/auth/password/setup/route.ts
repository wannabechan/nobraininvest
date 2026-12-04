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
    const recoveryCodesOnce = await setupPassword({ ...body, request });
    return json({ recoveryCodesOnce });
  } catch (error) {
    return errorResponse(error);
  }
}
