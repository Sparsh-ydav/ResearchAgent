import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Deletes stored PDFs whose project has just been removed. Server only: browsers may not delete
 * files. A failure is logged, not shown: the project is gone, and no one can open the files.
 */
export async function deleteFiles(paths: string[]): Promise<void> {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!paths.length) return;
  if (!key) return console.error(`SUPABASE_SECRET_KEY is missing, so ${paths.length} files were left behind`);
  const admin = createClient(publicEnv.supabaseUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await admin.storage.from("sources").remove(paths.slice(i, i + 100));
    if (error) console.error("Files left behind:", error.message);
  }
}
