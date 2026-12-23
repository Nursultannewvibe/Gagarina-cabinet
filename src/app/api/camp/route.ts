import { NextRequest, NextResponse } from "next/server";
import { db, campIntake, HttpError } from "@/lib/server";
import { SEC_HEADERS } from "@/lib/headers";
const H = { "cache-control": "no-store", ...SEC_HEADERS };
export const dynamic = "force-dynamic";

// Вебхук Webflow (form_submission) с лендинга /kys-intensiv. Ключ передаётся в адресе, в коде только его хэш.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    return NextResponse.json(await campIntake(await db(), req.nextUrl.searchParams.get("key"), body), { headers: H });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status, headers: H });
    console.error("camp intake failed", String(e));
    return NextResponse.json({ error: "server error" }, { status: 500, headers: H }); // 500 → Webflow повторит доставку
  }
}
