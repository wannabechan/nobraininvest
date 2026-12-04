import { isPlaceholder, timingSafeStringEqual } from "@/lib/security";

export type AdminTokenStatus = "configured" | "missing";

export function adminTokenStatus(): AdminTokenStatus {
  const value = process.env.ADMIN_PWTOKEN;
  if (value == null || isPlaceholder(value)) return "missing";
  if (value !== value.trim()) return "missing";
  if (Buffer.byteLength(value, "utf8") < 32) return "missing";
  return "configured";
}

export type AdminTokenCheck = "match" | "mismatch" | "not_configured" | "too_long" | "empty";

export function checkAdminToken(input: string): AdminTokenCheck {
  if (adminTokenStatus() !== "configured") return "not_configured";
  if (input.length === 0) return "empty";
  if (Buffer.byteLength(input, "utf8") > 512) return "too_long";
  const secret = process.env.ADMIN_PWTOKEN ?? "";
  return timingSafeStringEqual(input, secret) ? "match" : "mismatch";
}
