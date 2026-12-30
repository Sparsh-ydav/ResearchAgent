import { expect, test } from "@playwright/test";

test("a visitor can use the app as a guest from the front page and the sign-in page", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Use as guest" })).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: "Use as guest" }).first().click();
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
