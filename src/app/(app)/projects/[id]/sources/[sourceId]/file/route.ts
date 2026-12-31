import { getUser } from "@/lib/supabase/server";
import { pdfDisposition } from "@/lib/sources";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function refuse(status: number, message: string) {
  return new Response(message, { status, headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
}
const notFound = () => refuse(404, "This file doesn't exist, or you don't have access to it.");

/** Streams a source's PDF. Both reads use the visitor's own access, so only members get past them. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; sourceId: string }> }) {
  const { id, sourceId } = await params;
  if (!UUID.test(id) || !UUID.test(sourceId)) return notFound();

  const { supabase, user } = await getUser();
  if (!user) return notFound();

  const { data: source } = await supabase
    .from("sources")
    .select("title, file_path")
    .eq("id", sourceId)
    .eq("project_id", id)
    .maybeSingle();
  if (!source?.file_path) return notFound();

  const { data: file, error } = await supabase.storage.from("sources").download(source.file_path).asStream();
  if (error || !file) {
    console.error("Couldn't read a source file:", error?.message);
    return refuse(502, "The file couldn't be opened just now. Please try again.");
  }

  return new Response(file, {
    headers: { ...HEADERS, "Content-Type": "application/pdf", "Content-Disposition": pdfDisposition(source.title) },
  });
}
