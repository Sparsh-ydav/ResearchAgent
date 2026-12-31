import { getUser } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/errors";
import { buildPackage } from "@/lib/viva/package";
import { checkPaper } from "@/lib/viva/verify";
import type { VivaData } from "@/lib/viva/types";

export const runtime = "nodejs";
/** A long thesis takes a while to set. This is the most a free Vercel plan allows. */
export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

/** Plain text that the page can show. */
function refuse(status: number, message: string) {
  return new Response(message, { status, headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
}

/**
 * Generates a package and answers with the ZIP. Every generation is written to the activity log, so
 * it is a POST from our own page: nothing that follows or preloads links can start one.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return refuse(403, "Generate the package from its page in ResearchMate.");

  const { id } = await params;
  const missing = () => refuse(404, "This page doesn't exist, or you don't have access to it.");
  if (!UUID.test(id)) return missing();

  const { supabase, user } = await getUser();
  if (!user) return refuse(401, "You're signed out. Sign in again, then generate the package.");

  const { data: member } = await supabase.from("project_members").select("role").eq("project_id", id).eq("user_id", user.id).maybeSingle();
  if (member?.role !== "professor") return missing();

  // Checks the role again, logs the generation, and reads everything in one go.
  const { data, error } = await supabase.rpc("generate_viva_package", { p_project_id: id });
  if (error || !data) {
    console.error("Couldn't generate a viva package:", error?.message);
    return refuse(502, friendlyDbError(error, "We couldn't collect the project's records just now. Please try again."));
  }

  try {
    const viva = data as unknown as VivaData;
    const zip = await buildPackage({ ...viva, text_problems: await checkPaper(supabase, viva) });
    return new Response(zip as Uint8Array<ArrayBuffer>, {
      headers: { ...HEADERS, "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="viva-package.zip"' },
    });
  } catch (reason) {
    console.error("Couldn't build the files of a viva package:", reason);
    return refuse(500, "The records were collected, but the files couldn't be made. Please try again.");
  }
}
