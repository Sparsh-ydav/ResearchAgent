import Link from "next/link";
import { Sheet } from "@/components/sheet";

export default function NotFound() {
  return (
    <main id="main" className="site flex min-h-screen flex-col">
      <Sheet figure={5} title="Not found">
        <p>This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
        <Link href="/projects" prefetch={false} className="btn-primary mt-6">
          Back to your projects
        </Link>
      </Sheet>
    </main>
  );
}
