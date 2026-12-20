import { expect, test } from "@playwright/test";

test("unauthenticated visitors are sent to Google sign-in", async ({ page }) => {
  await page.goto("/");
  await page.waitForURL(/\/auth\/signin/);
  await expect(page.getByRole("button", { name: /continue with google/i })).toBeVisible();
});

test("API rejects unauthorized access", async ({ request }) => {
  const res = await request.get("/api/posts");
  expect(res.status()).toBe(401);
});

test("admin queue is not reachable without a session", async ({ page }) => {
  await page.goto("/admin");
  await page.waitForURL(/\/auth\/signin/);
});
