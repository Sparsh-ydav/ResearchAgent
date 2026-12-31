import { Mark, getSchema } from "@tiptap/core";
import { Node, type Schema } from "@tiptap/pm/model";
import { Step } from "@tiptap/pm/transform";
import StarterKit from "@tiptap/starter-kit";
import type { Json } from "@/lib/database.types";

/**
 * Ties a passage to something kept outside the text, by its id. The mark moves with the words.
 * Several may overlap, and text typed at its edge stays outside it.
 */
const anchor = (name: string) =>
  Mark.create({
    name,
    excludes: "",
    inclusive: false,
    keepOnSplit: false,
    addAttributes: () => ({
      id: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute(`data-${name}`),
        renderHTML: ({ id }: Record<string, unknown>) => ({ [`data-${name}`]: id }),
      },
    }),
    parseHTML: () => [{ tag: `span[data-${name}]` }],
    renderHTML: ({ HTMLAttributes }) => ["span", HTMLAttributes, 0],
  });

/**
 * What a section may contain. The editor, the save action and the approval check all use this, so
 * it must work without a browser.
 *
 * Nothing here may edit the document by itself (such as adding a last empty paragraph, or turning
 * addresses into links): that would also run when someone else's edit arrives, and every open
 * browser would then send its own copy of the change.
 */
export const paperExtensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    link: { autolink: false, openOnClick: false, HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } },
    code: false,
    codeBlock: false,
    horizontalRule: false,
    strike: false,
    trailingNode: false,
    underline: false,
  }),
  anchor("comment"),
  anchor("suggestion"),
];

export const paperSchema = getSchema(paperExtensions);

/** The database's default for sections.content. */
export const EMPTY_DOC: Json = { type: "doc", content: [{ type: "paragraph" }] };

/** The stored text or an edit isn't something this editor can have written. */
export class PaperError extends Error {}

/** Runs `work`, turning any failure into a PaperError. ProseMirror throws several kinds. */
export function parsing<T>(work: () => T): T {
  try {
    return work();
  } catch (error) {
    throw error instanceof PaperError ? error : new PaperError(error instanceof Error ? error.message : String(error));
  }
}

function checkAttrs(attrs: Record<string, unknown>) {
  for (const [name, value] of Object.entries(attrs)) {
    const plain = value === null || ["string", "number", "boolean"].includes(typeof value);
    if (!plain || (name === "href" && value !== null && typeof value !== "string")) throw new PaperError(`Invalid ${name}`);
  }
}

/** Throws unless the document fits the schema and can be drawn safely. */
export function checkDoc(doc: Node) {
  parsing(() => {
    doc.check();
    doc.descendants((node) => {
      checkAttrs(node.attrs);
      node.marks.forEach((mark) => checkAttrs(mark.attrs));
    });
  });
}

export function parseDoc(content: unknown, schema: Schema = paperSchema): Node {
  const doc = parsing(() => Node.fromJSON(schema, content));
  if (doc.type !== schema.topNodeType) throw new PaperError("Not a document");
  checkDoc(doc);
  return doc;
}

export function parseSteps(steps: unknown[], schema: Schema = paperSchema): Step[] {
  return parsing(() => steps.map((step) => Step.fromJSON(schema, step)));
}

/** The document after these steps. Throws a PaperError if one doesn't fit. */
export function applySteps(doc: Node, steps: unknown[]): Node {
  return parsing(() =>
    parseSteps(steps, doc.type.schema).reduce((current, step) => {
      const { doc: next, failed } = step.apply(current);
      if (!next) throw new PaperError(failed ?? "Step failed");
      return next;
    }, doc),
  );
}
