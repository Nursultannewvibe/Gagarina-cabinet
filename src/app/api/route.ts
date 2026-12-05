import { NextRequest, NextResponse } from "next/server";
import { db, state, act, sessionAcc, COOKIE, HttpError } from "@/lib/server";

export const dynamic = "force-dynamic";

function cookieStr(v: string, maxAge: number) {
  return `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export async function GET(req: NextRequest) {
  try {
    const D = await db();
    const me = await sessionAcc(D, req.cookies.get(COOKIE)?.value);
    return NextResponse.json(await state(D, me), { headers: { "cache-control": "no-store" } });
  } catch (e) { return err(e); }
}

export async function POST(req: NextRequest) {
  try {
    if (req.headers.get("x-zk") !== "1") return NextResponse.json({ error: "bad request" }, { status: 400 }); // защита от CSRF с чужих форм
    const D = await db();
    const token = req.cookies.get(COOKIE)?.value;
    const me = await sessionAcc(D, token);
    const body: any = await req.json().catch(() => ({}));
    let cookie = "";
    if (body?.action === "logout" && token) await D.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
    const res = await act(D, me, body, (v, age) => { cookie = cookieStr(v, age); });
    const r = NextResponse.json(res, { headers: { "cache-control": "no-store" } });
    if (cookie) r.headers.append("set-cookie", cookie);
    return r;
  } catch (e) { return err(e); }
}

function err(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: "Ошибка сервера, попробуйте ещё раз" }, { status: 500 });
}
