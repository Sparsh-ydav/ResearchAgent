"use client";

import { useEffect, useState } from "react";
import { SignInForm } from "@/components/session/sign-in-form";

type Props = Pick<React.ComponentProps<typeof SignInForm>, "next" | "address" | "button" | "canRemember" | "askRole">;

/** The form on a sign-in page. When the link is opened in another tab, this one moves on too. */
export function LoginForm(props: Props) {
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!sent) return;
    let stop = () => {};
    let left = false;
    void import("@/components/session/session-client").then(({ sessionCookies, whoIsHere }) => {
      if (left) return;
      const before = sessionCookies();
      const timer = setInterval(async () => {
        if (sessionCookies() === before) return;
        const answer = await whoIsHere(false);
        if (!left && answer.found === "someone" && answer.email) window.location.reload();
      }, 2_000);
      stop = () => clearInterval(timer);
    });
    return () => {
      left = true;
      stop();
    };
  }, [sent]);

  return <SignInForm {...props} onSent={(to) => setSent(!!to)} />;
}
