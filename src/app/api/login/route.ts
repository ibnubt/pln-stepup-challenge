import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE, createSessionToken, credentialsOk, usingDefaultPassword } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isHttps = (req: NextRequest) =>
  req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";

export async function POST(req: NextRequest) {
  let body: { username?: unknown; password?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    /* body kosong / bukan JSON → dianggap salah */
  }
  const username = typeof body.username === "string" ? body.username : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!credentialsOk(username, password)) {
    await new Promise((r) => setTimeout(r, 600)); // perlambat tebak-tebakan password
    return NextResponse.json({ ok: false, error: "Username atau password salah." }, { status: 401 });
  }
  if (usingDefaultPassword()) console.warn("[auth] ADMIN_PASSWORD belum diisi di .env — masih memakai password bawaan.");

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps(req),
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}
