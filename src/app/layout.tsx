import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "nobrain invest",
  description: "매주 정해진 시간에 확인하고 증권사에서 직접 실행하는 ETF 행동 지시",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
