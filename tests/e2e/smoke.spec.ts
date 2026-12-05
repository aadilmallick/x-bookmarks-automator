import { expect, test } from "@playwright/test";

test.describe("signed-out surface", () => {
  test("the landing page renders the product and a sign-in path", async ({ page }) => {
    await page.goto("/");

    await expect(page.locator("body")).toContainText(/markvault/i);

    const signIn = page.getByRole("link", { name: /sign in|get started|log in|start free/i }).first();
    await expect(signIn).toBeVisible();
  });

  test("the dashboard is gated behind auth", async ({ page }) => {
    await page.goto("/dashboard");
    await page.waitForURL(/\/login/);

    expect(page.url()).toContain("/login");
    await expect(page.locator("body")).toContainText(/sign in|email/i);
  });

  test("the billing page is gated behind auth", async ({ page }) => {
    await page.goto("/billing");
    await page.waitForURL(/\/login/);
    expect(page.url()).toContain("/login");
  });

  test("the login page exposes the email field and Google sign-in", async ({ page }) => {
    await page.goto("/login");

    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.getByRole("button", { name: /google/i })).toBeVisible();
  });

  test("unknown routes render the not-found page", async ({ page }) => {
    const response = await page.goto("/definitely-not-a-route");
    expect(response?.status()).toBe(404);
  });
});
