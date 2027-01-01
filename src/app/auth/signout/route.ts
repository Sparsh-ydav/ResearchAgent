import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSessionCookie } from "@/lib/supabase/session";
import { publicEnv } from "@/lib/env";
import { cookies } from "next/headers";

export async function POST(request: Request) {
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return new NextResponse(null, { status: 403 });
  const next = String((await request.formData().catch(() => null))?.get("next") ?? "");
  const supabase = await createClient();
  // This browser only: an editor open on another device keeps its session.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) console.error("Couldn't end a session at Supabase:", error.message);
  // Signed out means signed out here, also when Supabase didn't answer.
  const jar = await cookies();
  jar.getAll().filter((c) => isSessionCookie(c.name)).forEach((c) => jar.set(c.name, "", { path: "/", maxAge: 0 }));

  const to = new URL("/login?out=1", publicEnv.siteUrl());
  if (next) to.searchParams.set("next", next); // checked where it is used
  return NextResponse.redirect(to, { status: 303 });
}
