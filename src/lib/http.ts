import { NextResponse } from "next/server";
import { AppError, toPublicError } from "@/lib/errors";

export function json(data: unknown, status = 200, headers?: Record<string, string>): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...headers,
    },
  });
}

export function errorResponse(error: unknown): NextResponse {
  const mapped = toPublicError(error);
  return json(mapped.body, mapped.status, mapped.headers);
}

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) {
    throw new AppError("AUTH_REQUIRED", "요청 출처를 확인할 수 없습니다.", 403);
  }
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new AppError("AUTH_REQUIRED", "요청 출처를 확인할 수 없습니다.", 403);
  }
  if (originHost !== host) {
    throw new AppError("AUTH_REQUIRED", "요청 출처를 확인할 수 없습니다.", 403);
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError("CONFIG_ERROR", "요청 본문을 읽을 수 없습니다.", 400);
  }
}
