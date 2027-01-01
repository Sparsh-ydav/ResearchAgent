"use client";

import { useEffect, useRef } from "react";

type Shortcut = { does: string; keys: string[][] };
type Group = { name: string; shortcuts: Shortcut[] };

/** The same test the editor uses to choose between Command and Control. */
const isMac = () => /Mac|iP(hone|[oa]d)/.test(navigator.platform);

function groups(mac: boolean, canEdit: boolean): Group[] {
  const mod = mac ? "Command" : "Ctrl";
  const alt = mac ? "Option" : "Alt";
  const comments: Group = { name: "Comments", shortcuts: [{ does: "Comment, or open the comment at the cursor", keys: [[mod, alt, "M"]] }] };
  const around: Group = {
    name: "Moving around",
    shortcuts: [
      { does: "Next section", keys: [[alt, "Page Down"]] },
      { does: "Previous section", keys: [[alt, "Page Up"]] },
      { does: "Along the toolbar", keys: [["Left"], ["Right"]] },
      ...(canEdit ? [{ does: "From the sources back to the text", keys: [["Esc"]] }] : []),
      { does: "Leave focus mode", keys: [["Esc"]] },
      { does: "Show this list", keys: [[mod, "/"]] },
    ],
  };
  if (!canEdit) return [comments, around];
  return [
    {
      name: "Words",
      shortcuts: [
        { does: "Bold", keys: [[mod, "B"]] },
        { does: "Italic", keys: [[mod, "I"]] },
        { does: "Link", keys: [[mod, "K"]] },
        { does: "Undo", keys: [[mod, "Z"]] },
        { does: "Redo", keys: mac ? [[mod, "Shift", "Z"]] : [[mod, "Y"], [mod, "Shift", "Z"]] },
        { does: "New line in the same paragraph", keys: [["Shift", "Enter"]] },
      ],
    },
    {
      name: "Paragraphs",
      shortcuts: [
        { does: "Heading", keys: [[mod, alt, "2"]] },
        { does: "Subheading", keys: [[mod, alt, "3"]] },
        { does: "Ordinary text", keys: [[mod, alt, "0"]] },
        { does: "Bulleted list", keys: [[mod, "Shift", "8"]] },
        { does: "Numbered list", keys: [[mod, "Shift", "7"]] },
        { does: "Quote", keys: [[mod, "Shift", "B"]] },
        { does: "Move a list item in", keys: [["Tab"]] },
        { does: "Move a list item out", keys: [["Shift", "Tab"]] },
      ],
    },
    {
      name: "Typed at the start of a paragraph",
      shortcuts: [
        { does: "Choose from a list, also to cite a source", keys: [["/"]] },
        { does: "Heading", keys: [["##", "Space"]] },
        { does: "Subheading", keys: [["###", "Space"]] },
        { does: "Bulleted list", keys: [["-", "Space"]] },
        { does: "Numbered list", keys: [["1.", "Space"]] },
        { does: "Quote", keys: [[">", "Space"]] },
      ],
    },
    comments,
    around,
  ];
}

/** The keyboard shortcuts of the writing screen. */
export function Shortcuts({ open, onClose, canEdit }: { open: boolean; onClose(): void; canEdit: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);

  // The browser gives the keyboard back to whatever had it when the dialog closes.
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="shortcuts"
      aria-labelledby="shortcuts-heading"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
    >
      {open && (
        <div className="shortcuts-body">
          <div className="shortcuts-head">
            <h2 id="shortcuts-heading" className="font-display">
              Keyboard shortcuts
            </h2>
            <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
              Close
            </button>
          </div>
          <div className="shortcuts-groups">
            {groups(isMac(), canEdit).map(({ name, shortcuts }) => (
              <section key={name}>
                <h3>{name}</h3>
                <dl>
                  {shortcuts.map(({ does, keys }) => (
                    <div key={does}>
                      <dt>{does}</dt>
                      <dd>
                        {keys.map((combination, i) => (
                          <span key={i}>
                            {i > 0 && " or "}
                            {combination.map((k) => (
                              <kbd key={k}>{k}</kbd>
                            ))}
                          </span>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
      )}
    </dialog>
  );
}
