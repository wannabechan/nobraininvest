import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const PLACEHOLDERS = new Set([
  "REPLACE_WITH_RANDOM_256_BIT_SECRET",
  "GENERATE_CRYPTOGRAPHIC_SECRET",
  "CONFIGURE_KEY",
  "CONFIGURE_PROVIDER",
  "postgresql://...",
]);

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function timingSafeStringEqual(left: string, right: string): boolean {
  const a = createHash("sha256").update(left, "utf8").digest();
  const b = createHash("sha256").update(right, "utf8").digest();
  return timingSafeEqual(a, b);
}

export function isPlaceholder(value: string | undefined | null): boolean {
  if (value == null) return true;
  const trimmed = value.trim();
  return trimmed.length === 0 || PLACEHOLDERS.has(value) || PLACEHOLDERS.has(trimmed);
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip") ?? "unknown";
}

export function requestId(request: Request): string {
  return request.headers.get("x-request-id") ?? randomToken(16);
}
