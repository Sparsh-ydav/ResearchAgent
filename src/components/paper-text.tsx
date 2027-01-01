import type { ReactNode } from "react";
import type { Mark, Node } from "@tiptap/pm/model";
import { safeHref } from "@/lib/sources";

const children = (node: Node, inner?: boolean) => node.children.map((child, i) => <PaperNode key={i} node={child} inner={inner} />);

function withMark(text: ReactNode, mark: Mark): ReactNode {
  if (mark.type.name === "bold") return <strong>{text}</strong>;
  if (mark.type.name === "italic") return <em>{text}</em>;
  const href = mark.type.name === "link" && safeHref(mark.attrs.href);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {text}
    </a>
  ) : (
    text // comments and suggestions belong to the live text
  );
}

function PaperNode({ node, inner }: { node: Node; inner?: boolean }) {
  switch (node.type.name) {
    case "text":
      return node.marks.reduceRight<ReactNode>(withMark, node.text);
    case "hardBreak":
      return <br />;
    case "heading": {
      const Heading = `h${(node.attrs.level === 2 ? 2 : 3) + (inner ? 1 : 0)}` as "h2" | "h3" | "h4";
      return <Heading>{children(node)}</Heading>;
    }
    case "bulletList":
      return <ul>{children(node, inner)}</ul>;
    case "orderedList":
      return <ol start={node.attrs.start}>{children(node, inner)}</ol>;
    case "listItem":
      return <li>{children(node, inner)}</li>;
    case "blockquote":
      return <blockquote>{children(node, inner)}</blockquote>;
    default:
      return <p>{node.childCount ? children(node) : <br />}</p>;
  }
}

/** A stored text, drawn without an editor. `inner` sets its headings one level lower, under a section's own title. */
export function PaperText({ doc, inner }: { doc: Node; inner?: boolean }) {
  return <div className="manuscript">{children(doc, inner)}</div>;
}
