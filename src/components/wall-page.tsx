import { MarkWall, paletteVars, type MarkName } from "@/components/superui/proof-marks";

/** Single-purpose screens (sign in, new project, invitation): giant title woven over a wall, one solid plate. */
export function WallPage({
  mark,
  title,
  intro,
  children,
}: {
  mark: MarkName;
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="su relative isolate grow overflow-hidden" style={paletteVars(mark)}>
      <div className="absolute inset-0 -z-20" aria-hidden="true">
        <MarkWall name={mark} cell={150} variant="tone" />
      </div>
      <div className="absolute inset-y-0 right-0 -z-10 w-1/4 sm:w-[44%]" aria-hidden="true">
        <MarkWall name={mark} cell={96} />
      </div>
      <div className="px-4 pb-16 pt-8 lg:px-8 lg:pt-12">
        <h1 className="su-giant su-front relative max-w-[88vw] text-[13vw] sm:text-[10vw] lg:text-[calc(var(--u)*9.4)]">{title}</h1>
        <div className="relative z-10 mt-2 max-w-2xl lg:-mt-1 lg:ml-[calc(var(--u)*8)]">
          <div className="card su-ear">
            {intro && <p className="mb-6 max-w-[48ch] pr-6 text-lg">{intro}</p>}
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
