"use client";

import Link from "@/components/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Avatar } from "./avatar";

/**
 * Who is signed in, and what they can do about it. A plain <details>, so it opens without
 * JavaScript too; the script closes it after a choice, on Escape and on a click elsewhere.
 */
export function AccountMenu({ id, name, email }: { id: string; name: string; email: string | null }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const away = (event: Event) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, []);

  return (
    <details
      ref={menu}
      className="account-menu"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !menu.current?.open) return;
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }}
      onClick={(event) => {
        if ((event.target as Element).closest("a")) menu.current!.open = false; // also a link to this very page
      }}
    >
      <summary>
        <Avatar id={id} size={36} />
        <span className="account-name">{name}</span>
        <span className="sr-only">, account menu</span>
      </summary>
      <div className="account-panel">
        <p className="account-who">
          <strong>{name}</strong>
          <span>{email ?? "Temporary account, in this browser only"}</span>
        </p>
        <ul>
          {!email && (
            <li className="sm:hidden">
              <Link href="/login">Sign in with email</Link>
            </li>
          )}
          <li>
            <Link href={`/people/${id}`} prefetch={false}>
              Your profile
            </Link>
          </li>
          <li>
            <Link href="/account" prefetch={false}>
              Account settings
            </Link>
          </li>
          {email && (
            <li>
              <form action="/auth/signout" method="post">
                <button type="submit">Sign out</button>
              </form>
            </li>
          )}
        </ul>
      </div>
    </details>
  );
}
