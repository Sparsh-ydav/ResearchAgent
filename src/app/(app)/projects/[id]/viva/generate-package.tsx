"use client";

import { useEffect, useRef, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { formatDateTime } from "@/lib/format";
import { CHAIN_JSON, PACKAGE_PDF, chainDetail, chainHeadline, downloadName, textHeadline } from "@/lib/viva/names";
import type { ChainResult } from "@/lib/viva/types";

type Package = { chain: ChainResult; name: string; pdf: string; zip: string; pdfSize: number; zipSize: number };

const OFFLINE = "We couldn't reach the server. Check your connection and try again.";

function size(bytes: number) {
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} kB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** Takes the PDF and the chain result out of the ZIP, so that both downloads are one generation. */
async function openPackage(zip: Blob, title: string): Promise<Package> {
  const { strFromU8, unzipSync } = await import("fflate");
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()), { filter: ({ name }) => name === PACKAGE_PDF || name === CHAIN_JSON });
  const chain = JSON.parse(strFromU8(files[CHAIN_JSON])) as ChainResult;
  const pdf = new Blob([files[PACKAGE_PDF] as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
  return {
    chain,
    name: downloadName(title, chain.generated_at),
    pdf: URL.createObjectURL(pdf),
    zip: URL.createObjectURL(zip),
    pdfSize: pdf.size,
    zipSize: zip.size,
  };
}

export function GeneratePackage({ projectId, title }: { projectId: string; title: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<Package>();
  const urls = useRef<string[]>([]);

  const release = () => urls.current.splice(0).forEach((url) => URL.revokeObjectURL(url));
  useEffect(() => release, []);

  async function generate() {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch(`/projects/${projectId}/viva/package`, { method: "POST" });
      if (!response.ok) {
        const plain = response.headers.get("content-type")?.startsWith("text/plain");
        throw new Error(plain ? await response.text() : "Something went wrong. Please try again.");
      }
      const next = await openPackage(await response.blob(), title);
      release();
      urls.current = [next.pdf, next.zip];
      setResult(next);
    } catch (reason) {
      // fetch() fails with a TypeError when it gets no answer.
      setError(reason instanceof TypeError ? OFFLINE : reason instanceof Error ? reason.message : OFFLINE);
    }
    setPending(false);
  }

  const chain = result?.chain;
  return (
    <div>
      <p className="max-w-[56ch]">
        Each package shows the project at one moment, and generating one is recorded in the activity log. It takes a few seconds, or longer for a long
        project.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
        <button type="button" onClick={generate} aria-disabled={pending} className="btn-primary aria-disabled:cursor-wait aria-disabled:opacity-60">
          {pending ? "Generating…" : result ? "Generate a new package" : "Generate viva package"}
        </button>
      </div>
      <div className="mt-3">
        <FormStatus error={error} success={result && !pending && !error ? "Your package is ready." : undefined} />
      </div>

      {result && chain && (
        <section aria-labelledby="ready-heading" className="mt-8 border-t-2 border-ink pt-5" data-testid="viva-result">
          <h3 id="ready-heading" className="font-display text-2xl font-bold leading-tight tracking-[-0.02em]">
            Package from <time dateTime={chain.generated_at}>{formatDateTime(chain.generated_at)}</time>
          </h3>
          <div className="mt-4 flex flex-wrap gap-4">
            <a href={result.pdf} download={`${result.name}.pdf`} className="btn-outline">
              Download PDF ({size(result.pdfSize)})
            </a>
            <a href={result.zip} download={`${result.name}.zip`} className="btn-outline">
              Download ZIP ({size(result.zipSize)})
            </a>
          </div>
          <p className="mt-3 max-w-[56ch] text-base">Save them before you leave this page. ResearchMate doesn&apos;t keep a copy.</p>

          <p className="mt-7 flex items-baseline gap-2.5 text-xl">
            <span aria-hidden="true" className={`inline-block size-3.5 shrink-0 rounded-full ${chain.problems.length ? "bg-red" : "bg-teal"}`} />
            <strong>{chainHeadline(chain)}</strong>
          </p>
          <p className="mt-1 max-w-[56ch]">{chainDetail(chain)}</p>
          <p className="mt-3 flex items-center gap-2.5">
            <span aria-hidden="true" className={`inline-block size-3.5 shrink-0 rounded-full ${chain.text_problems.length ? "bg-red" : "bg-teal"}`} />
            <strong>{textHeadline(chain.text_problems)}</strong>
          </p>
          {!!chain.text_problems.length && <p className="mt-1 max-w-[56ch]">{chain.text_problems.slice(0, 12).join("; ")}.</p>}
          {!!chain.problems.length && (
            <ul className="mt-2 list-disc pl-5">
              {chain.problems.slice(0, 20).map((p, i) => (
                <li key={i}>
                  Entry {p.id}: {p.problem}
                </li>
              ))}
              {chain.problems.length > 20 && <li>And {chain.problems.length - 20} more, listed in the PDF</li>}
            </ul>
          )}
          <dl className="mt-4">
            <dt className="font-bold">Latest hash</dt>
            <dd className="[overflow-wrap:anywhere]" data-testid="latest-hash">
              {chain.latest_hash}
            </dd>
          </dl>
        </section>
      )}
    </div>
  );
}
