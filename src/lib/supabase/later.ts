/**
 * The browser's database client, fetched when something first needs it. It is a third of a page's
 * scripts, and no page needs it to show itself, so nobody waits for it on a slow connection.
 */
export const clientLater = () => import("./client").then(({ createClient }) => createClient());
