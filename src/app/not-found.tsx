import type { Metadata } from "next";
import Link from "@/components/link";
import { Sheet } from "@/components/sheet";
import { PublicPage } from "@/components/site/public-page";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <PublicPage>
      <Sheet figure={5} title="Not found">
        <p>This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
        <p className="mt-4">If someone sent you the address, check that you copied all of it, and that you are signed in with the email address they invited.</p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link href="/projects" prefetch={false} className="btn-primary">
            Back to your projects
          </Link>
          <Link href="/help#problems" className="btn-secondary">
            Common problems
          </Link>
          <Link href="/" className="btn-secondary">
            Front page
          </Link>
        </div>
      </Sheet>
    </PublicPage>
  );
}
