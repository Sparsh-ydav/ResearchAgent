import { expect } from "@playwright/test";
import { test } from "./helpers";

test("a visitor can use the app as a guest from the front page and the sign-in page", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Use as a professor (guest)" })).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: "Use as a professor (guest)" }).first().click();
  await expect(page).toHaveURL("/projects");
  await expect(page.getByRole("navigation", { name: "Account" })).toContainText("Guest");
  await expect(page.getByText("Nothing here to defend yet.")).toBeVisible();
});

for (const path of ["/", "/login", "/no-such-page"]) {
  test(`looking at ${path} does not create an account`, async ({ page, context }) => {
    await page.goto(path);
    await page.waitForTimeout(1500); // long enough for links in view to be prefetched
    expect((await context.cookies()).filter((c) => c.name.includes("auth-token"))).toEqual([]);
  });
}

test("a guest whose account has ended is told so, and the page stays", async ({ page }) => {
  await page.goto("/projects/new");
  await page.getByLabel("Title").fill("A title nobody has saved");
  await page.context().clearCookies();
  const dialog = page.getByRole("dialog", { name: "This guest account has ended" });
  await expect(dialog).toContainText("can't be signed in to again");
  await dialog.getByRole("button", { name: "Look at the page" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("A title nobody has saved");

  await page.getByRole("button", { name: "What you can do" }).click();
  await dialog.getByRole("link", { name: "Start as a new guest" }).click();
  await expect(page).toHaveURL("/projects");
  await expect(page.getByText("Nothing here to defend yet.")).toBeVisible();
});
