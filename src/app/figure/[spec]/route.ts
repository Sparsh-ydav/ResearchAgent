import { FIGURE_COUNT, SEED_MAX } from "@/components/site/figures";
import { PRINT, figureFile } from "@/components/site/dot-figure";

/** GET /figure/<kind>-<seed>-<large|small>.svg. Pure drawing: no user data, so it is public and cached for good. */
export async function GET(_request: Request, { params }: { params: Promise<{ spec: string }> }) {
  const match = /^(\d)-(\d{1,4})-(large|small)\.svg$/.exec((await params).spec);
  const [kind, seed] = [Number(match?.[1]), Number(match?.[2])];
  if (!match || kind >= FIGURE_COUNT || seed < 1 || seed > SEED_MAX) return new Response("Not found", { status: 404 });
  return new Response(figureFile(kind, seed, match[3] as keyof typeof PRINT), {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable" },
  });
}
