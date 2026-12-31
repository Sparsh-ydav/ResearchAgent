import type { ReactNode } from "react";
import type { Mark, Node } from "@tiptap/pm/model";
import { safeHref } from "@/lib/sources";

const children = (node: Node) => node.children.map((child, i) => <PaperNode key={i} node={child} />);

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

function PaperNode({ node }: { node: Node }) {
  switch (node.type.name) {
    case "text":
      return node.marks.reduceRight<ReactNode>(withMark, node.text);
    case "hardBreak":
      return <br />;
    case "heading":
      return node.attrs.level === 2 ? <h2>{children(node)}</h2> : <h3>{children(node)}</h3>;
    case "bulletList":
      return <ul>{children(node)}</ul>;
    case "orderedList":
      return <ol start={node.attrs.start}>{children(node)}</ol>;
    case "listItem":
      return <li>{children(node)}</li>;
    case "blockquote":
      return <blockquote>{children(node)}</blockquote>;
    default:
      return <p>{node.childCount ? children(node) : <br />}</p>;
  }
}

/** A stored text, drawn without an editor. */
export function PaperText({ doc }: { doc: Node }) {
  return <div className="manuscript">{children(doc)}</div>;
}
