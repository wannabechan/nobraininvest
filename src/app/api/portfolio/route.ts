import { currentUser } from "@/lib/auth/service";
import { AppError } from "@/lib/errors";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/http";
import { initializePortfolio, listPortfolios } from "@/lib/portfolio/service";

export const runtime = "nodejs";

async function userOrThrow() {
  const user = await currentUser();
  if (!user) throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
  return user;
}

export async function GET() {
  try {
    const user = await userOrThrow();
    const portfolios = await listPortfolios(user.id);
    return json({
      portfolios: portfolios.map((portfolio) => ({
        id: portfolio.id,
        name: portfolio.name,
        mode: portfolio.mode,
        startedOn: portfolio.startedOn,
        startingCashUsd: portfolio.startingCashUsd,
        initialDeploymentPending: portfolio.initialDeploymentPending,
        createdAt: portfolio.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await userOrThrow();
    return json(await initializePortfolio(user.id, await readJson(request)));
  } catch (error) {
    return errorResponse(error);
  }
}
