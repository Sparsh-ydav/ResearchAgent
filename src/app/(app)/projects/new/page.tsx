import type { Metadata } from "next";
import { NewProjectForm } from "./new-project-form";
import { WallPage } from "@/components/wall-page";

export const metadata: Metadata = { title: "New project" };

export default function NewProjectPage() {
  return (
    <WallPage
      mark="pilcrow"
      title="New project"
      intro="You’ll be the supervising professor. You can invite your student next."
    >
      <NewProjectForm />
    </WallPage>
  );
}
