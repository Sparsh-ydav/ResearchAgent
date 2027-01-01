"use client";

import { createPortal } from "react-dom";
import NextLink, { useLinkStatus } from "next/link";

/** Pages without anyone's data. They are ready-made, so fetching them ahead costs nothing. */
const READY_MADE = /^\/(help|about|privacy|terms|contact)?(#|$)/;

/**
 * Every link within the site. A bar at the top of the window answers a click until the page is there.
 *
 * Pages with someone's projects are not fetched ahead: all Next.js can fetch of those is an empty
 * frame, and a list of projects would ask the server for one per link.
 */
export default function Link({ children, prefetch, ...props }: React.ComponentProps<typeof NextLink>) {
  const ahead = prefetch ?? (typeof props.href === "string" && READY_MADE.test(props.href) ? null : false);
  return (
    <NextLink prefetch={ahead} {...props}>
      {children}
      <OnItsWay />
    </NextLink>
  );
}

function OnItsWay() {
  return useLinkStatus().pending ? createPortal(<div className="on-its-way" aria-hidden="true" />, document.body) : null;
}
