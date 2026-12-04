import { logout } from "@/lib/auth/service";
import { assertSameOrigin, errorResponse, json } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await logout(request);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
