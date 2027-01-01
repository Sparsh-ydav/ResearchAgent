import { NextResponse } from "next/server";
import { publicEnv } from "@/lib/env";
import { paperDocx } from "@/lib/paper-export/docx";
import { loadPaper } from "@/lib/paper-export/load";
import { attachment, paperFileName, type MemberPaper } from "@/lib/paper-export/paper";
import { getUser } from "@/lib/supabase/server";
import { paperPdf } from "@/lib/viva/document";

export const runtime = "nodejs";
/** A long thesis takes a while to set. */
export const maxDuration = 120;

const HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

const FORMATS: Record<string, { type: string; make: (paper: MemberPaper) => Uint8Array | Promise<Uint8Array> }> = {
  pdf: { type: "application/pdf", make: (paper) => paperPdf(paper, "the Word download") },
  docx: { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", make: paperDocx },
};

/** Plain text that the page can show. */
function refuse(status: number, message: string) {
  return new Response(message, { status, headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
}

/** GET /projects/<id>/download?format=pdf|docx: the whole paper as a file, for every member. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const extension = new URL(request.url).searchParams.get("format") ?? "pdf";
  const format = Object.hasOwn(FORMATS, extension) ? FORMATS[extension] : null;
  if (!format) return refuse(404, "The paper can be downloaded as a PDF or a Word document.");

  const { supabase, user } = await getUser();
  if (!user) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(`/projects/${id}/read`)}`, publicEnv.siteUrl()), { headers: HEADERS });

  let paper: MemberPaper | null;
  try {
    paper = await loadPaper(supabase, id, user.id);
  } catch (reason) {
    console.error("Couldn't read a paper to download:", reason);
    return refuse(502, "We couldn't read the paper just now. Please try again.");
  }
  if (!paper) return refuse(404, "This paper doesn't exist, or you don't have access to it.");

  try {
    const file = await format.make(paper);
    return new Response(file as Uint8Array<ArrayBuffer>, {
      headers: { ...HEADERS, "Content-Type": format.type, "Content-Disposition": attachment(paperFileName(paper.project.title, paper.generated_at, extension)) },
    });
  } catch (reason) {
    console.error(`Couldn't make a ${extension} file of a paper:`, reason);
    return refuse(500, "The file couldn't be made. Please try again.");
  }
}
