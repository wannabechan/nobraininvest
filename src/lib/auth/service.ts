import { randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { checkAdminToken } from "@/lib/auth/admin-token";
import { emailAllowed, isValidEmail, normalizeEmail } from "@/lib/auth/allowlist";
import { checkPasswordPolicy } from "@/lib/auth/password-policy";
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from "@/lib/auth/password";
import { getDb } from "@/lib/db";
import { auditEvents, authRateLimits, recoveryCodes, sessions, users } from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import { clientIp, randomToken, sha256Hex } from "@/lib/security";

const SESSION_COOKIE = "nbi_session";
const SESSION_SECONDS = 60 * 60 * 24 * 7;

type Database = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

function sessionCookie() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_SECONDS,
  };
}

function windowStart(windowMs: number): Date {
  return new Date(Math.floor(Date.now() / windowMs) * windowMs);
}

async function bumpLimit(key: string, windowMs: number): Promise<number> {
  const db = getDb();
  const start = windowStart(windowMs);
  const rows = await db
    .insert(authRateLimits)
    .values({ bucketKey: key, windowStart: start, count: 1 })
    .onConflictDoUpdate({
      target: [authRateLimits.bucketKey, authRateLimits.windowStart],
      set: { count: sql`${authRateLimits.count} + 1` },
    })
    .returning({ count: authRateLimits.count });
  return Number(rows[0]?.count ?? 1);
}

async function enforceLimit(key: string, limit: number, windowMs: number): Promise<void> {
  const count = await bumpLimit(key, windowMs);
  if (count > limit) {
    const retry = Math.ceil((windowStart(windowMs).getTime() + windowMs - Date.now()) / 1000);
    throw new AppError("RATE_LIMITED", "시도 횟수가 많습니다. 잠시 후 다시 시도하세요.", 429, {
      "Retry-After": String(Math.max(retry, 1)),
    });
  }
}

async function assertBelow(key: string, limit: number, windowMs: number): Promise<void> {
  const db = getDb();
  const start = windowStart(windowMs);
  const rows = await db
    .select({ count: authRateLimits.count })
    .from(authRateLimits)
    .where(and(eq(authRateLimits.bucketKey, key), eq(authRateLimits.windowStart, start)));
  if ((rows[0]?.count ?? 0) >= limit) {
    const retry = Math.ceil((start.getTime() + windowMs - Date.now()) / 1000);
    throw new AppError("RATE_LIMITED", "시도 횟수가 많습니다. 잠시 후 다시 시도하세요.", 429, {
      "Retry-After": String(Math.max(retry, 1)),
    });
  }
}

async function recordFailure(key: string, windowMs: number): Promise<void> {
  await bumpLimit(key, windowMs);
}

function recoverySet(): { plain: string[]; hashes: string[] } {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let index = 0; index < 8; index += 1) {
    const hex = randomBytes(16).toString("hex");
    plain.push(hex.match(/.{4}/g)?.join("-") ?? hex);
    hashes.push(sha256Hex(hex));
  }
  return { plain, hashes };
}

function canonicalRecoveryCode(input: string): string {
  return input.toLowerCase().replace(/[^a-f0-9]/g, "");
}

async function audit(input: {
  tx?: Tx;
  actor: string | null;
  action: string;
  resourceId?: string | null;
  result: string;
  requestId?: string | null;
}): Promise<void> {
  const values = {
    actor: input.actor,
    action: input.action,
    resourceId: input.resourceId ?? null,
    result: input.result,
    summary: null,
    requestId: input.requestId ?? null,
  };
  if (input.tx) {
    await input.tx.insert(auditEvents).values(values);
    return;
  }
  await getDb().insert(auditEvents).values(values);
}

export async function passwordStep(emailInput: string, request: Request): Promise<"DENIED" | "FIRST_SETUP" | "PASSWORD_REQUIRED"> {
  const ipKey = `password-step:${sha256Hex(clientIp(request))}`;
  await enforceLimit(ipKey, 20, 60_000);
  if (!isValidEmail(emailInput.trim())) {
    throw new AppError("CONFIG_ERROR", "이메일 형식을 확인해 주세요.", 400);
  }
  const email = normalizeEmail(emailInput);
  if (!emailAllowed(email)) {
    await audit({ actor: null, action: "auth.password_step", result: "denied", requestId: request.headers.get("x-request-id") });
    return "DENIED";
  }
  const db = getDb();
  const rows = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.normalizedEmail, email));
  return rows[0]?.passwordHash ? "PASSWORD_REQUIRED" : "FIRST_SETUP";
}

function assertPasswords(password: string, confirm: string, email: string): void {
  if (password !== confirm) {
    throw new AppError("PASSWORD_POLICY_FAILED", "새 비밀번호와 확인이 일치하지 않습니다.", 400);
  }
  const policy = checkPasswordPolicy(password, email);
  if (!policy.ok) throw new AppError("PASSWORD_POLICY_FAILED", policy.message, 400);
}

async function rejectAdminToken(result: ReturnType<typeof checkAdminToken>): Promise<never> {
  if (result === "not_configured") {
    throw new AppError("ADMIN_TOKEN_NOT_CONFIGURED", "관리자 비밀번호 설정이 필요합니다.", 503);
  }
  throw new AppError("ADMIN_TOKEN_INVALID", "관리자 비밀번호를 확인해 주세요.", 400);
}

export async function setupPassword(input: {
  email: string;
  adminToken: string;
  newPassword: string;
  confirmPassword: string;
  request: Request;
}): Promise<string[]> {
  if (!isValidEmail(input.email.trim())) {
    throw new AppError("CONFIG_ERROR", "이메일 형식을 확인해 주세요.", 400);
  }
  const email = normalizeEmail(input.email);
  const emailKey = `setup:${sha256Hex(email)}`;
  const ipKey = `setup-ip:${sha256Hex(clientIp(input.request))}`;
  await assertBelow(emailKey, 5, 900_000);
  await assertBelow(ipKey, 20, 900_000);
  if (!emailAllowed(email)) {
    await recordFailure(emailKey, 900_000);
    await recordFailure(ipKey, 900_000);
    throw new AppError("FORBIDDEN_EMAIL", "접근 불가입니다.", 403);
  }
  const token = checkAdminToken(input.adminToken);
  if (token !== "match") {
    await recordFailure(emailKey, 900_000);
    await recordFailure(ipKey, 900_000);
    await rejectAdminToken(token);
  }
  try {
    assertPasswords(input.newPassword, input.confirmPassword, email);
  } catch (error) {
    await recordFailure(emailKey, 900_000);
    await recordFailure(ipKey, 900_000);
    throw error;
  }

  const db = getDb();
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${email}, 0))`);
      const existing = await tx.select().from(users).where(eq(users.normalizedEmail, email)).for("update");
      if (existing[0]?.passwordHash) {
        throw new AppError("SETUP_ALREADY_COMPLETED", "이미 비밀번호가 설정되어 있습니다.", 409);
      }
      const passwordHash = await hashPassword(input.newPassword);
      let userId = existing[0]?.id;
      if (userId) {
        await tx
          .update(users)
          .set({
            passwordHash,
            passwordChangedAt: new Date(),
            credentialVersion: existing[0]!.credentialVersion + 1,
          })
          .where(eq(users.id, userId));
      } else {
        const inserted = await tx
          .insert(users)
          .values({ normalizedEmail: email, passwordHash, passwordChangedAt: new Date(), credentialVersion: 1 })
          .returning({ id: users.id });
        userId = inserted[0]?.id;
      }
      if (!userId) throw new AppError("CONFIG_ERROR", "계정을 저장하지 못했습니다.", 500);
      const codes = recoverySet();
      await tx.insert(recoveryCodes).values(codes.hashes.map((codeHash) => ({ userId, codeHash })));
      await audit({
        tx,
        actor: email,
        action: "auth.setup",
        resourceId: userId,
        result: "success",
        requestId: input.request.headers.get("x-request-id"),
      });
      return codes.plain;
    });
  } catch (error) {
    if (!(error instanceof AppError && error.code === "PASSWORD_POLICY_FAILED")) {
      await recordFailure(emailKey, 900_000);
      await recordFailure(ipKey, 900_000);
    }
    throw error;
  }
}

export async function login(input: { email: string; password: string; request: Request }): Promise<string> {
  if (!isValidEmail(input.email.trim())) {
    throw new AppError("INVALID_CREDENTIALS", "이메일 또는 비밀번호를 확인하세요.", 401);
  }
  const email = normalizeEmail(input.email);
  const emailKey = `login:${sha256Hex(email)}`;
  const ipKey = `login-ip:${sha256Hex(clientIp(input.request))}`;
  await assertBelow(emailKey, 5, 900_000);
  await assertBelow(ipKey, 30, 900_000);
  if (!emailAllowed(email)) {
    await verifyPassword(DUMMY_PASSWORD_HASH, input.password);
    throw new AppError("FORBIDDEN_EMAIL", "접근 불가입니다.", 403);
  }
  const db = getDb();
  const token = await db.transaction(async (tx) => {
    const existing = await tx.select().from(users).where(eq(users.normalizedEmail, email)).for("update");
    const user = existing[0];
    const passwordHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const matches = await verifyPassword(passwordHash, input.password);
    if (!user?.passwordHash || !matches) {
      throw new AppError("INVALID_CREDENTIALS", "이메일 또는 비밀번호를 확인하세요.", 401);
    }
    const fresh = await tx.select().from(users).where(eq(users.id, user.id));
    if (fresh[0]?.credentialVersion !== user.credentialVersion || fresh[0]?.passwordHash !== user.passwordHash) {
      throw new AppError("INVALID_CREDENTIALS", "이메일 또는 비밀번호를 확인하세요.", 401);
    }
    const sessionToken = randomToken();
    await tx.insert(sessions).values({
      userId: user.id,
      tokenHash: sha256Hex(sessionToken),
      credentialVersion: user.credentialVersion,
      expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
    });
    await audit({
      tx,
      actor: email,
      action: "auth.login",
      resourceId: user.id,
      result: "success",
      requestId: input.request.headers.get("x-request-id"),
    });
    return sessionToken;
  }).catch(async (error: unknown) => {
    if (error instanceof AppError && error.code === "INVALID_CREDENTIALS") {
      await recordFailure(emailKey, 900_000);
      await recordFailure(ipKey, 900_000);
      await audit({ actor: email, action: "auth.login", result: "failure", requestId: input.request.headers.get("x-request-id") });
    }
    throw error;
  });
  return token;
}

export async function resetPassword(input: {
  email: string;
  proofType: "CURRENT_PASSWORD" | "RECOVERY_CODE" | "ADMIN_TOKEN";
  proof: string;
  newPassword: string;
  confirmPassword: string;
  request: Request;
}): Promise<string[]> {
  if (!isValidEmail(input.email.trim())) {
    throw new AppError("CONFIG_ERROR", "이메일 형식을 확인해 주세요.", 400);
  }
  const email = normalizeEmail(input.email);
  const emailKey = `reset:${sha256Hex(email)}`;
  const ipKey = `reset-ip:${sha256Hex(clientIp(input.request))}`;
  await assertBelow(emailKey, 5, 900_000);
  await assertBelow(ipKey, 20, 900_000);
  if (!emailAllowed(email)) {
    await recordFailure(emailKey, 900_000);
    await recordFailure(ipKey, 900_000);
    throw new AppError("FORBIDDEN_EMAIL", "접근 불가입니다.", 403);
  }
  try {
    assertPasswords(input.newPassword, input.confirmPassword, email);
  } catch (error) {
    await recordFailure(emailKey, 900_000);
    await recordFailure(ipKey, 900_000);
    throw error;
  }
  const db = getDb();
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${email}, 0))`);
      const existing = await tx.select().from(users).where(eq(users.normalizedEmail, email)).for("update");
      const user = existing[0];
      if (!user?.passwordHash) {
        throw new AppError("FIRST_SETUP_REQUIRED", "최초 로그인입니다. 비밀번호를 설정하세요.", 409);
      }
      let recoveryId: string | null = null;
      if (input.proofType === "CURRENT_PASSWORD") {
        const matches = await verifyPassword(user.passwordHash, input.proof);
        if (!matches) throw new AppError("INVALID_CREDENTIALS", "기존 비밀번호를 확인해 주세요.", 401);
      } else if (input.proofType === "ADMIN_TOKEN") {
        const token = checkAdminToken(input.proof);
        if (token !== "match") await rejectAdminToken(token);
      } else if (input.proofType === "RECOVERY_CODE") {
        const codeHash = sha256Hex(canonicalRecoveryCode(input.proof));
        const codes = await tx
          .select()
          .from(recoveryCodes)
          .where(and(eq(recoveryCodes.userId, user.id), eq(recoveryCodes.codeHash, codeHash), isNull(recoveryCodes.consumedAt), isNull(recoveryCodes.revokedAt)))
          .for("update");
        if (!codes[0]) throw new AppError("RECOVERY_CODE_INVALID", "복구코드를 확인해 주세요.", 401);
        recoveryId = codes[0].id;
      } else {
        throw new AppError("CONFIG_ERROR", "확인할 수 없는 재설정 방법입니다.", 400);
      }
      const passwordHash = await hashPassword(input.newPassword);
      const nextVersion = user.credentialVersion + 1;
      await tx
        .update(users)
        .set({ passwordHash, passwordChangedAt: new Date(), credentialVersion: nextVersion })
        .where(and(eq(users.id, user.id), eq(users.credentialVersion, user.credentialVersion)));
      if (recoveryId) {
        await tx.update(recoveryCodes).set({ consumedAt: new Date() }).where(eq(recoveryCodes.id, recoveryId));
      }
      await tx
        .update(recoveryCodes)
        .set({ revokedAt: new Date() })
        .where(and(eq(recoveryCodes.userId, user.id), isNull(recoveryCodes.revokedAt)));
      await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt)));
      const codes = recoverySet();
      await tx.insert(recoveryCodes).values(codes.hashes.map((codeHash) => ({ userId: user.id, codeHash })));
      await audit({
        tx,
        actor: email,
        action: "auth.reset",
        resourceId: user.id,
        result: "success",
        requestId: input.request.headers.get("x-request-id"),
      });
      return codes.plain;
    });
  } catch (error) {
    await recordFailure(emailKey, 900_000);
    await recordFailure(ipKey, 900_000);
    if (error instanceof AppError && (error.code === "INVALID_CREDENTIALS" || error.code === "RECOVERY_CODE_INVALID" || error.code === "ADMIN_TOKEN_INVALID")) {
      await audit({ actor: email, action: "auth.reset", result: "failure", requestId: input.request.headers.get("x-request-id") });
    }
    throw error;
  }
}

export async function rotateRecoveryCodes(input: { userId: string; email: string; currentPassword: string; request: Request }): Promise<string[]> {
  const emailKey = `rotate:${sha256Hex(input.email)}`;
  await assertBelow(emailKey, 5, 900_000);
  const db = getDb();
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx.select().from(users).where(eq(users.id, input.userId)).for("update");
      const user = existing[0];
      if (!user?.passwordHash || !emailAllowed(user.normalizedEmail)) {
        throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
      }
      const matches = await verifyPassword(user.passwordHash, input.currentPassword);
      if (!matches) throw new AppError("INVALID_CREDENTIALS", "기존 비밀번호를 확인해 주세요.", 401);
      await tx.update(recoveryCodes).set({ revokedAt: new Date() }).where(and(eq(recoveryCodes.userId, user.id), isNull(recoveryCodes.revokedAt)));
      const codes = recoverySet();
      await tx.insert(recoveryCodes).values(codes.hashes.map((codeHash) => ({ userId: user.id, codeHash })));
      await audit({ tx, actor: user.normalizedEmail, action: "auth.recovery_rotate", resourceId: user.id, result: "success" });
      return codes.plain;
    });
  } catch (error) {
    await recordFailure(emailKey, 900_000);
    throw error;
  }
}

export async function establishSession(token: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, sessionCookie());
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", { ...sessionCookie(), maxAge: 0 });
}

export type CurrentUser = { id: string; email: string; credentialVersion: number; passwordChangedAt: Date | null };

export async function currentUser(): Promise<CurrentUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = getDb();
  const rows = await db
    .select({
      sessionId: sessions.id,
      credentialVersion: sessions.credentialVersion,
      expiresAt: sessions.expiresAt,
      revokedAt: sessions.revokedAt,
      userId: users.id,
      email: users.normalizedEmail,
      userVersion: users.credentialVersion,
      passwordChangedAt: users.passwordChangedAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, sha256Hex(token)));
  const row = rows[0];
  if (!row || row.revokedAt || row.expiresAt.getTime() <= Date.now()) return null;
  if (row.credentialVersion !== row.userVersion) return null;
  if (!emailAllowed(row.email)) return null;
  return {
    id: row.userId,
    email: row.email,
    credentialVersion: row.userVersion,
    passwordChangedAt: row.passwordChangedAt,
  };
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await currentUser();
  if (!user) throw new AppError("AUTH_REQUIRED", "로그인이 필요합니다.", 401);
  return user;
}

export async function logout(request: Request): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = getDb();
    await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.tokenHash, sha256Hex(token)), isNull(sessions.revokedAt)));
    await audit({ actor: null, action: "auth.logout", result: "success", requestId: request.headers.get("x-request-id") });
  }
  await clearSessionCookie();
}
