import type { Metadata } from "next";
import { NewProjectForm } from "./new-project-form";
import { Sheet } from "@/components/sheet";

export const metadata: Metadata = { title: "New project" };

export default function NewProjectPage() {
  return (
    <Sheet
      figure={1}
      title="New project"
      intro="You’ll be the supervising professor. You can invite your student next."
    >
      <NewProjectForm />
    </Sheet>
  );
}
