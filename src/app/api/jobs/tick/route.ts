import { DateTime } from "luxon";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { jobRuns } from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import { errorResponse, json } from "@/lib/http";
import { marketConnection } from "@/lib/market-data/status";
import { isPlaceholder, timingSafeStringEqual } from "@/lib/security";
import { KST } from "@/lib/strategy/schedule";

export const runtime = "nodejs";

async function handle(request: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    const header = request.headers.get("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (isPlaceholder(secret) || !secret || !timingSafeStringEqual(token, secret)) {
      throw new AppError("AUTH_REQUIRED", "작업 인증이 필요합니다.", 401);
    }
    const date = DateTime.now().setZone(KST).toISODate() ?? "unknown";
    const jobKey = `daily-tick:${date}`;
    const db = getDb();
    const existing = await db.select().from(jobRuns).where(eq(jobRuns.jobKey, jobKey));
    if (existing[0]?.status === "succeeded") {
      return json({ ok: true, skipped: true, jobKey });
    }
    const market = marketConnection();
    const detail = market.connected
      ? "공급자 호출은 이 빌드에서 수행하지 않습니다."
      : "시장 데이터 키가 없어 시세를 수집하지 않았습니다. 가짜 가격은 저장하지 않습니다.";
    if (existing[0]) {
      await db
        .update(jobRuns)
        .set({ status: "succeeded", finishedAt: new Date(), attempt: existing[0].attempt + 1, detail, errorCode: null })
        .where(and(eq(jobRuns.jobKey, jobKey), isNull(jobRuns.finishedAt)));
    } else {
      await db.insert(jobRuns).values({
        jobKey,
        status: "succeeded",
        startedAt: new Date(),
        finishedAt: new Date(),
        attempt: 1,
        detail,
      });
    }
    return json({ ok: true, jobKey, market: market.message });
  } catch (error) {
    return errorResponse(error);
  }
}

export function GET(request: Request) {
  return handle(request);
}

export function POST(request: Request) {
  return handle(request);
}
