"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { EditorContent, useEditor } from "@tiptap/react";
import { paperExtensions } from "@/lib/sync/schema";
import { countWords } from "@/lib/words";
import { SelectionMenu } from "@/components/editor/selection-menu";
import { SlashMenu } from "@/components/editor/slash-menu";
import { CitePanel } from "@/components/editor/cite-panel";
import { SectionGuide } from "@/components/editor/section-guide";
import { WordGoal } from "@/components/editor/word-goal";
import { Shortcuts } from "@/components/editor/shortcuts";

export function Preview({ projectId, sections }: { projectId: string; sections: { id: string; title: string; word_goal: number | null }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [log, setLog] = useState("");
  const [cite, setCite] = useState(false);
  const [reader, setReader] = useState(false);
  const [, tick] = useState(0);
  const editor = useEditor({ extensions: paperExtensions, immediatelyRender: false, content: "<p></p>", editorProps: { attributes: { class: "manuscript", role: "textbox", "aria-label": "Preview text", "aria-multiline": "true" }, scrollThreshold: { top: 66, bottom: 0, left: 0, right: 0 } }, onUpdate: () => tick((n) => n + 1) });
  useEffect(() => { Object.assign(window, { ed: editor }); }, [editor]);
  const words = editor ? countWords(editor.getJSON()) : 0;
  const s = sections[0];
  return (
    <div className="workspace">
      <div className="workspace-text">
        <div className="workspace-bar flex flex-wrap items-center gap-6">
          <button type="button" onClick={() => setOpen(true)}>Shortcuts</button>
          <button type="button" onClick={() => setReader(!reader)}>Reader</button>
          {s && <WordGoal sectionId={s.id} words={words} goal={s.word_goal} onChanged={() => router.refresh()} />}
          <output>{log}</output>
        </div>
        <SectionGuide title="Introduction" words={words} canEdit={!reader} />
        {editor && <EditorContent editor={editor} />}
        {editor && <SelectionMenu editor={editor} canEdit={!reader} onComment={() => setLog("comment")} onImprove={() => setLog("improve")} onLink={() => setLog("link")} />}
        {editor && !reader && <SlashMenu editor={editor} onCite={() => { setCite(true); setLog("cite"); }} />}
      </div>
      <div className="workspace-side">
        <CitePanel editor={editor} projectId={projectId} canEdit={!reader} autoFocus={cite} />
      </div>
      <Shortcuts open={open} onClose={() => setOpen(false)} canEdit={!reader} />
    </div>
  );
}
