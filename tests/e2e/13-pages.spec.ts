import { expect } from "@playwright/test";
import { createProjectWithStudent, test } from "./helpers";

const PAGES = [
  { path: "/help", title: "Help" },
  { path: "/about", title: "Show your working." },
  { path: "/privacy", title: "Privacy" },
  { path: "/terms", title: "Terms" },
  { path: "/contact", title: "Contact us" },
];
const LINKS = ["Projects", "Help", "About", "Privacy", "Terms", "Contact"];

test("anyone can read the public pages, and looking opens no account", async ({ page, context }) => {
  for (const { path, title } of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const footer = page.getByRole("navigation", { name: "Site", exact: true });
    for (const name of LINKS) await expect(footer.getByRole("link", { name, exact: true })).toBeVisible();

    // Every link into the same page leads somewhere.
    const missing = await page
      .locator('a[href^="#"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")!.slice(1)).filter((id) => !document.getElementById(id)));
    expect(missing).toEqual([]);
  }
  expect((await context.cookies()).filter((cookie) => cookie.name.includes("auth-token"))).toEqual([]);
});

test("links between the public pages lead to a real place", async ({ page }) => {
  const targets = new Set<string>();
  for (const { path } of PAGES) {
    await page.goto(path);
    const links = await page.locator('main a[href*="#"]').evaluateAll((all) => all.map((link) => link.getAttribute("href")!));
    links.filter((href) => href.startsWith("/")).forEach((href) => targets.add(href));
  }
  expect(targets.size).toBeGreaterThan(0);
  for (const target of targets) {
    await page.goto(target);
    await expect(page.locator(`[id="${target.split("#")[1]}"]`)).toBeInViewport();
  }
});

test("a phone shows the public pages without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const { path } of PAGES) {
    await page.goto(path);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(extra, path).toBeLessThanOrEqual(0);
    // The frame cuts off what sticks out, so the words are measured too.
    const cut = await page.locator("main :is(h1, h2, h3, p, li, a, dt, dd, td):not(.sr-only)").evaluateAll((all) => {
      const range = document.createRange();
      return all
        .filter((element) => {
          range.selectNodeContents(element);
          return range.getBoundingClientRect().right > innerWidth + 1;
        })
        .map((element) => element.textContent);
    });
    expect(cut, path).toEqual([]);
  }
});

test("a wrong address leads on to help", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Not found" })).toBeVisible();
  await page.getByRole("link", { name: "Common problems" }).click();
  await expect(page).toHaveURL(/\/help#problems$/);
  await expect(page.getByRole("heading", { name: "Common problems" })).toBeInViewport();
});

test("search engines find the public pages and nothing else", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const { path } of PAGES) expect(sitemap).toContain(`${path}</loc>`);
  expect(sitemap).not.toMatch(/\/(?:projects|people|account|login|guest)/);
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /projects");
  expect(robots).toContain("/sitemap.xml");
});

test("the footer is on the screens of the app too", async ({ browser }) => {
  const { student, projectPath } = await createProjectWithStudent(browser);
  await student.goto(projectPath);
  await student.getByRole("navigation", { name: "Site", exact: true }).getByRole("link", { name: "Help", exact: true }).click();
  await expect(student.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
  await student.context().close();
});
