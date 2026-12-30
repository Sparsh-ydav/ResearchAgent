import { FigureImage } from "@/components/site/cursor-figure";

/** Titles run from one word to 200 characters; longer ones are set smaller. */
export function titleSize(title: string): 0 | 1 | 2 {
  return title.length <= 22 ? 0 : title.length <= 64 ? 1 : 2;
}

/** Single-purpose screens: a giant title in front of a figure, and one column of work. */
export function Sheet({
  figure,
  title,
  intro,
  children,
}: {
  /** Which of the eight figures to print behind the title. */
  figure: number;
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="sheet grow">
      <FigureImage kind={figure} size="large" className="sheet-figure" />
      <h1 className="giant sheet-title" data-long={titleSize(title)}>
        {title}
      </h1>
      <div className="sheet-work">
        {intro && <p className="mb-6 max-w-[48ch]">{intro}</p>}
        {children}
      </div>
    </div>
  );
}
