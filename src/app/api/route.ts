import { NextRequest, NextResponse } from "next/server";
import { db, state, act, sessionAcc, COOKIE, HttpError, tokHash, backupByKey, fileGet } from "@/lib/server";
import { SEC_HEADERS } from "@/lib/headers";
const H = { "cache-control": "no-store", ...SEC_HEADERS };

export const dynamic = "force-dynamic";

// cookie живёт только под путём кабинета: остальные страницы сайта на том же домене его не получают
function cookieStr(v: string, maxAge: number, path: string) {
  return `${COOKIE}=${v}; Path=${path || "/"}; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

export async function GET(req: NextRequest) {
  try {
    const D = await db();
    const me = await sessionAcc(D, req.cookies.get(COOKIE)?.value);
    const fid = req.nextUrl.searchParams.get("file");
    if (fid) {
      const f = await fileGet(D, me, fid.replace(/[^0-9a-f]/g, "").slice(0, 32));
      const inline = /^image\/|^application\/pdf$/.test(f.mime) && req.nextUrl.searchParams.get("dl") !== "1";
      return new Response(f.bin, { headers: { ...H, "content-type": f.mime, "content-length": String(f.bin.length), "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}` } });
    }
    return NextResponse.json(await state(D, me), { headers: H });
  } catch (e) { return err(e); }
}

export async function POST(req: NextRequest) {
  try {
    if (req.headers.get("x-zk") !== "1") return NextResponse.json({ error: "bad request" }, { status: 400 }); // защита от CSRF с чужих форм
    const D = await db();
    const bkey = req.headers.get("x-backup-key");
    if (bkey !== null) return NextResponse.json(await backupByKey(D, bkey), { headers: H });
    const token = req.cookies.get(COOKIE)?.value;
    const me = await sessionAcc(D, token);
    const body: any = await req.json().catch(() => ({}));
    let cookie = "";
    if (body?.action === "logout" && token) await D.prepare("DELETE FROM sessions WHERE token = ?").bind(await tokHash(token)).run();
    if (body && typeof body === "object") body._ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "?";
    const path = req.nextUrl.basePath || "/";
    const res = await act(D, me, body, (v, age) => { cookie = cookieStr(v, age, path); });
    const r = NextResponse.json(res, { headers: H });
    if (cookie) { r.headers.append("set-cookie", cookie); if (path !== "/") r.headers.append("set-cookie", `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`); }
    return r;
  } catch (e) { return err(e); }
}

function err(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status, headers: H });
  console.error(e);
  return NextResponse.json({ error: "Ошибка сервера, попробуйте ещё раз" }, { status: 500 });
}
