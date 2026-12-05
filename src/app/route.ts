import { HTML } from "@/lib/ui";
export const dynamic = "force-dynamic";
export function GET() {
  return new Response(HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "same-origin" } });
}
