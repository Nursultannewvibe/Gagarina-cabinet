import { HTML } from "@/lib/ui";
import { SEC_HEADERS } from "@/lib/headers";
export const dynamic = "force-dynamic";
export function GET() {
  return new Response(HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...SEC_HEADERS } });
}
