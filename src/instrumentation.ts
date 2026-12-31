import type { Instrumentation } from "next";

/** One searchable line per failed request, with the code the visitor saw. No addresses or cookies. */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const { message, digest } = error as Error & { digest?: string };
  console.error(JSON.stringify({ level: "error", digest, message, method: request.method, route: context.routePath, kind: context.routeType }));
};
