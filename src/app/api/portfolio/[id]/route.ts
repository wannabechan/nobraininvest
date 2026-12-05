import { z } from "zod";
import { currentUser } from "@/lib/auth/service";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/http";
import { deletePortfolio, loadDashboard, updatePortfolio } from "@/lib/portfolio/service";

export const runtime = "nodejs";

async function userOrThrow() {
  const user = await currentUser();
  if (!user) throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
  return user;
}

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const user = await userOrThrow();
    const { id } = await params;
    return json(await loadDashboard(user.id, user.email, id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    assertSameOrigin(request);
    const user = await userOrThrow();
    const { id } = await params;
    await updatePortfolio(user.id, id, await readJson(request));
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    assertSameOrigin(request);
    const user = await userOrThrow();
    const { id } = await params;
    z.object({ confirm: z.literal(true) }).parse(await readJson(request));
    await deletePortfolio(user.id, id);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
