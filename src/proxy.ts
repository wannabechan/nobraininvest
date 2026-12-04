import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/auth") || pathname.startsWith("/api/jobs") || pathname === "/login") {
    return NextResponse.next();
  }
  const hasSession = request.cookies.has("nbi_session");
  if (!hasSession && pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: { code: "AUTH_REQUIRED", message: "로그인이 필요합니다." } },
      { status: 401, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  if (!hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  if (hasSession && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.svg).*)"],
};
