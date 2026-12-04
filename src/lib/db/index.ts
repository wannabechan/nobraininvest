import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { isPlaceholder } from "@/lib/security";

type Database = ReturnType<typeof drizzle<typeof schema>>;

const globalForDb = globalThis as unknown as { nbiSql?: ReturnType<typeof postgres>; nbiDb?: Database };

export function databaseConfigured(): boolean {
  return !isPlaceholder(process.env.DATABASE_URL) && (process.env.DATABASE_URL ?? "").startsWith("postgres");
}

export function getDb(): Database {
  if (!databaseConfigured()) {
    throw new Error("DATABASE_NOT_CONFIGURED");
  }
  if (!globalForDb.nbiSql || !globalForDb.nbiDb) {
    const sql = postgres(process.env.DATABASE_URL as string, {
      prepare: false,
      max: 1,
      idle_timeout: 20,
      connect_timeout: 15,
    });
    globalForDb.nbiSql = sql;
    globalForDb.nbiDb = drizzle(sql, { schema });
  }
  return globalForDb.nbiDb;
}
