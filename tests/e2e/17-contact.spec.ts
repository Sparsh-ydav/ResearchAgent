import { expect } from "@playwright/test";
import { test, uniqueEmail } from "./helpers";

test("anyone can send a message, and a mistake loses nothing that was typed", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Site", exact: true }).getByRole("link", { name: "Contact", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contact us" })).toBeVisible();

  const email = uniqueEmail("visitor");
  await page.getByLabel("Message").fill("Where is the database?");
  await page.getByLabel("Your email address").fill("not an address");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await expect(page.getByLabel("Your name")).toBeFocused();
  await expect(page.getByLabel("Message")).toHaveValue("Where is the database?");

  await page.getByLabel("Your name").fill("Ada");
  await page.getByLabel("Your email address").fill(email);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("heading", { name: "Message sent" })).toBeFocused();
  await expect(page.getByText(email)).toBeVisible();
  expect((await context.cookies()).filter((cookie) => cookie.name.includes("auth-token"))).toEqual([]);
});

test("the sixth message in a day is refused, and kept on the page", async ({ page }) => {
  const email = uniqueEmail("keen");
  for (let i = 1; i <= 6; i++) {
    await page.goto("/contact");
    await page.getByLabel("Your name").fill("Keen");
    await page.getByLabel("Your email address").fill(email);
    await page.getByLabel("Message").fill(`Message ${i}`);
    await page.getByRole("button", { name: "Send message" }).click();
    if (i < 6) await expect(page.getByRole("heading", { name: "Message sent" })).toBeVisible();
  }
  await expect(page.getByText("Too many messages were sent today, please try again tomorrow.")).toBeVisible();
  await expect(page.getByLabel("Message")).toHaveValue("Message 6");
});

test("no page prints an email address to write to", async ({ request }) => {
  for (const path of ["/", "/help", "/about", "/privacy", "/terms", "/contact", "/login"]) {
    expect(await (await request.get(path)).text(), path).not.toContain("mailto:");
  }
});
