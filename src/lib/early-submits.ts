/**
 * Runs before anything else on a page (layout.tsx). On a slow connection a form can be filled in and
 * sent before its scripts are there. The browser would then load the page again, with the fields
 * empty and what was typed in the address bar. This keeps the press until the form can answer it
 * (components/use-early-submit.ts).
 */
export const HOLD_EARLY_SUBMITS = `addEventListener("submit",function(e){var f=e.target;if(!f.hasAttribute("data-waits"))return;e.preventDefault();e.stopPropagation();f.early={by:e.submitter};f.setAttribute("data-sending","")},true)`;
