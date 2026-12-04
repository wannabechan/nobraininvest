import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public headers?: Record<string, string>,
  ) {
    super(message);
  }
}

export function toPublicError(error: unknown): { status: number; body: { error: { code: string; message: string } }; headers?: Record<string, string> } {
  if (error instanceof ZodError) {
    return { status: 400, body: { error: { code: "CONFIG_ERROR", message: "입력을 확인해 주세요." } } };
  }
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: { error: { code: error.code, message: error.message } },
      headers: error.headers,
    };
  }
  const message = error instanceof Error ? error.message : "";
  if (message === "DATABASE_NOT_CONFIGURED") {
    return {
      status: 503,
      body: { error: { code: "CONFIG_ERROR", message: "DATABASE_URL 연결이 필요합니다." } },
    };
  }
  if (message.includes("relation") && message.includes("does not exist")) {
    return {
      status: 503,
      body: { error: { code: "CONFIG_ERROR", message: "데이터베이스 마이그레이션이 필요합니다." } },
    };
  }
  console.error("unhandled", error instanceof Error ? error.name : "error");
  return {
    status: 500,
    body: { error: { code: "CONFIG_ERROR", message: "요청을 처리하지 못했습니다." } },
  };
}
