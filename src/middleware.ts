import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export async function middleware(req: NextRequest) {
  const authed = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  const path = req.nextUrl.pathname;
  // route publik (tanpa login): /login + layar display/kiosk untuk monitor
  const isPublic = path === "/login" || path.startsWith("/display") || path.startsWith("/kiosk");

  if (!authed && !isPublic) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  if (authed && path === "/login") {
    return NextResponse.redirect(new URL("/", req.url));
  }
  return NextResponse.next();
}

export const config = {
  // proteksi semua route kecuali aset statis, _next, dan /api (API memeriksa sesi sendiri)
  matcher: ["/((?!_next|api|favicon.ico|.*\\..*).*)"],
};
