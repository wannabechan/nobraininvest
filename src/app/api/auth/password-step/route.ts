import { passwordStep } from "@/lib/auth/service";
import { errorResponse, json, readJson, assertSameOrigin } from "@/lib/http";
import { z } from "zod";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = z.object({ email: z.string() }).parse(await readJson(request));
    const state = await passwordStep(body.email, request);
    return json({ state });
  } catch (error) {
    return errorResponse(error);
  }
}
