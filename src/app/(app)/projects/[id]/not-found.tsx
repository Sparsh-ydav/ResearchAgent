import Link from "@/components/link";
import { Sheet } from "@/components/sheet";

export default function ProjectNotFound() {
  return (
    <Sheet figure={5} title="Not found">
      <p>You can&apos;t open this project. Its professor may have deleted it, you may no longer be on it, or the address is wrong.</p>
      <p className="mt-4">Deleting a project destroys nothing: its professor can restore it at any time.</p>
      <p className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Link href="/projects" className="btn-primary">
          Back to your projects
        </Link>
        <Link href="/projects/deleted" className="btn-secondary">
          Deleted projects
        </Link>
      </p>
    </Sheet>
  );
}
