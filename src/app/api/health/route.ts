import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * For an uptime monitor: 200 while the site can reach its database, 503 when it can't. Strangers may
 * not read any table, so the healthy answer from Postgres is a refusal (42501).
 */
export async function GET() {
  try {
    const answer = await fetch(`${publicEnv.supabaseUrl()}/rest/v1/projects?select=id&limit=1`, {
      headers: { apikey: publicEnv.supabaseKey() },
      signal: AbortSignal.timeout(5_000),
      cache: "no-store",
    });
    const ok = answer.ok || (await answer.json()).code === "42501";
    if (ok) return Response.json({ ok }, { headers: { "Cache-Control": "no-store" } });
  } catch {}
  return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
}
