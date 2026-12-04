"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const links = [
  ["/", "오늘"],
  ["/actions", "행동"],
  ["/portfolio", "포트폴리오"],
  ["/reports", "리포트"],
  ["/history", "기록"],
  ["/performance", "성과"],
  ["/settings", "설정"],
  ["/system", "시스템"],
];

export function Shell({ email, children }: { email: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-teal">nobrain invest</p>
            <p className="text-xs text-muted">{email}</p>
          </div>
          <button
            type="button"
            className="rounded-full border border-line px-3 py-1 text-sm"
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              router.push("/login");
              router.refresh();
            }}
          >
            로그아웃
          </button>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 pb-3">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className={`whitespace-nowrap rounded-full px-3 py-1 text-sm ${pathname === href ? "bg-navy text-white" : "bg-paper text-navy"}`}>
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
