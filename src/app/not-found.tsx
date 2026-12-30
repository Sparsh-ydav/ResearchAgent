import Link from "next/link";
import { WallPage } from "@/components/wall-page";

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-screen flex-col">
      <WallPage mark="dele" title="Not found">
        <p className="pr-4 text-lg">This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
        <Link href="/projects" className="btn-primary mt-6">
          Back to your projects
        </Link>
      </WallPage>
    </main>
  );
}
