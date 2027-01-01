/** How the parts of a page, and the tabs of a browser, tell each other about the session. */

/** On `window`: nothing can be saved from this page for now. Its detail is true if nothing ever can, as after a guest account. */
export const SIGNED_OUT = "researchmate:signed-out";
/** On `window`: the same person is signed in again, so whatever was waiting can be sent. */
export const SIGNED_IN_AGAIN = "researchmate:signed-in-again";
/** On `window`: send what is waiting now, because this person wants to leave. */
export const SAVE_NOW = "researchmate:save-now";
/** On `window`: show the way to sign in again. */
export const ASK_TO_SIGN_IN = "researchmate:ask-to-sign-in";

export type News =
  /** `userId` pressed Sign out in some tab. */
  | { kind: "signing out"; userId: string }
  /** ...and wants their edits sent first. */
  | { kind: "save now"; userId: string }
  /** A tab where someone has just signed in asks whether another one was waiting for that. */
  | { kind: "anyone waiting?"; userId: string }
  | { kind: "waiting"; userId: string };

export function newsChannel(onNews: (news: News) => void) {
  // Missing only in very old browsers, where tabs find out when they get the focus.
  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("researchmate:session");
  if (channel) channel.onmessage = ({ data }) => onNews(data as News);
  return { tell: (news: News) => channel?.postMessage(news), close: () => channel?.close() };
}
