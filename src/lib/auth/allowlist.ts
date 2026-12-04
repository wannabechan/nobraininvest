import { isPlaceholder } from "@/lib/security";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type Allowlist = { ok: true; emails: Set<string> } | { ok: false; reason: "empty" | "invalid" };

export function parseAllowlist(raw = process.env.admin_email): Allowlist {
  if (raw == null || raw.trim() === "" || isPlaceholder(raw)) {
    return { ok: false, reason: "empty" };
  }
  const parts = raw
    .split(/[,;\n]/)
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
  if (parts.length === 0) return { ok: false, reason: "empty" };
  if (parts.some((part) => !EMAIL_PATTERN.test(part) || part.includes("*"))) {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, emails: new Set(parts) };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email) && !email.includes("*");
}

export function emailAllowed(email: string): boolean {
  const list = parseAllowlist();
  if (!list.ok) return false;
  return list.emails.has(normalizeEmail(email));
}
