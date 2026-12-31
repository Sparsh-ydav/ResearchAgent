import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NameForm } from "./name-form";
import { Sheet } from "@/components/sheet";
import { getUser, rows } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login?next=/account");
  const person = rows(await supabase.from("users").select("display_name").eq("id", user.id).maybeSingle());
  return (
    <Sheet figure={7} title="Your name" intro="It appears beside everything you do, and on the first page of the paper and the viva package.">
      <NameForm name={person?.display_name ?? ""} />
    </Sheet>
  );
}
