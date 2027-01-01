import { FIGURE_COUNT, SEED_MAX } from "@/components/site/figures";
import { PRINT, figureFile, pairFile } from "@/components/site/dot-figure";

/** The figures on the public pages are drawn while the site is built, so no visitor waits for them. */
export function generateStaticParams() {
  const kinds = Array.from({ length: FIGURE_COUNT }, (_, kind) => [`${kind}-1-plate.svg`, `${kind}-1-large.svg`]);
  return ["pair.svg", ...kinds.flat()].map((spec) => ({ spec }));
}

/** GET /figure/<kind>-<seed>-<large|small|plate>.svg, or /figure/pair.svg. Pure drawing: no user data, so it is public and cached for good. */
export async function GET(_request: Request, { params }: { params: Promise<{ spec: string }> }) {
  const { spec } = await params;
  if (spec === "pair.svg") return picture(pairFile());
  const match = /^(\d)-(\d{1,4})-(large|small|plate)\.svg$/.exec(spec);
  const [kind, seed] = [Number(match?.[1]), Number(match?.[2])];
  if (!match || kind >= FIGURE_COUNT || seed < 1 || seed > SEED_MAX) return new Response("Not found", { status: 404 });
  return picture(figureFile(kind, seed, match[3] as keyof typeof PRINT));
}

const picture = (svg: string) =>
  new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable" } });
