import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto max-w-lg">
      <h1 className="text-2xl font-bold">Not found</h1>
      <p className="mt-2">This page doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <Link href="/projects" className="mt-4 inline-block underline">
        Back to your projects
      </Link>
    </div>
  );
}
