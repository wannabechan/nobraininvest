"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

export function Shell({ email, children }: { email: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const onHome = pathname === "/";
  return (
    <div className="min-h-screen bg-paper">
      <header className="border-b border-line bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4">
          <Link href="/" className="min-w-0">
            <p className="text-base font-semibold tracking-tight text-navy">nobrain invest</p>
            <p className="truncate text-xs text-muted">{email}</p>
          </Link>
          <div className="flex items-center gap-2">
            {!onHome ? (
              <Link href="/" className="rounded-lg px-3 py-1.5 text-sm text-navy hover:bg-paper">
                목록
              </Link>
            ) : null}
            <button
              type="button"
              className="rounded-lg border border-line px-3 py-1.5 text-sm"
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                router.push("/login");
                router.refresh();
              }}
            >
              로그아웃
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">{children}</main>
    </div>
  );
}
