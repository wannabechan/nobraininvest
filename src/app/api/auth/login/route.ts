import { z } from "zod";
import { establishSession, login } from "@/lib/auth/service";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = z.object({ email: z.string(), password: z.string() }).parse(await readJson(request));
    const token = await login({ ...body, request });
    await establishSession(token);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
