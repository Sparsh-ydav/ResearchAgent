"use client";

import Link from "@/components/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

type Choice = { name: string; label: string; options: { value: string; label: string }[] };
type Props = { label: string; hint: string; values: Record<string, string>; choices: Choice[]; found: string };

/** Search and choices for a long list. The view lives in the address, so it survives Back and can be shared. */
export function FilterForm({ label, hint, values, choices, found }: Props) {
  const router = useRouter();
  const path = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [text, setText] = useState(values.q ?? "");
  const [pending, start] = useTransition();
  useEffect(() => () => clearTimeout(timer.current), []);

  /** The address of the view. Choices that are at their default are left out. */
  const address = (changed: Record<string, string>) => {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries({ ...values, q: text, ...changed })) {
      if (value && value !== choices.find((c) => c.name === name)?.options[0].value) params.set(name, value);
    }
    return params.size ? `${path}?${params}` : path;
  };
  const search = (q: string) => start(() => router.replace(address({ q }), { scroll: false }));

  return (
    <form
      ref={form}
      role="search"
      className="filter-form"
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        clearTimeout(timer.current);
        search(text);
      }}
    >
      <div className="filter-search">
        <label htmlFor="filter-q" className="label">
          {label}
        </label>
        <input
          id="filter-q"
          name="q"
          type="search"
          value={text}
          placeholder={hint}
          autoComplete="off"
          enterKeyHint="search"
          className="input mt-1"
          onChange={(event) => {
            const q = event.currentTarget.value;
            setText(q);
            clearTimeout(timer.current);
            timer.current = setTimeout(search, 300, q);
          }}
        />
      </div>
      {choices.map((choice) => (
        <div key={choice.name} role="group" aria-label={choice.label} className="filter-choice">
          <span aria-hidden="true">{choice.label}</span>
          {choice.options.map((option, i) => (
            <Link
              key={option.value}
              href={address({ [choice.name]: option.value })}
              replace
              scroll={false}
              prefetch={false}
              className="filter-tab inline-flex items-center"
              aria-current={(values[choice.name] || choice.options[0].value) === option.value || (!values[choice.name] && !i) ? "true" : undefined}
            >
              {option.label}
            </Link>
          ))}
        </div>
      ))}
      <p role="status" className="filter-found">
        {found}
      </p>
    </form>
  );
}
