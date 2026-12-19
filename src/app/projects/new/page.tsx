import type { Metadata } from "next";
import { NewProjectForm } from "./new-project-form";

export const metadata: Metadata = { title: "New project" };

export default function NewProjectPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-bold">New research project</h1>
      <p className="mt-2 text-slate-700">You&apos;ll be the supervising professor. You can invite your student next.</p>
      <div className="card mt-6">
        <NewProjectForm />
      </div>
    </div>
  );
}
