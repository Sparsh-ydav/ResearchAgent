import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";

export async function POST(request: Request) {
  const next = String((await request.formData().catch(() => null))?.get("next") ?? "");
  const supabase = await createClient();
  // This browser only: an editor open on another device keeps its session.
  await supabase.auth.signOut({ scope: "local" });
  const to = new URL("/login", publicEnv.siteUrl());
  if (next) to.searchParams.set("next", next); // checked where it is used
  return NextResponse.redirect(to, { status: 303 });
}
