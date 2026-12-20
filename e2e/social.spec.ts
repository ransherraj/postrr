import { expect, test } from "@playwright/test";

const secret = process.env.TEST_LOGIN_SECRET;
const enabled = process.env.AUTH_TEST_LOGIN === "true" && Boolean(secret);

test.describe("authenticated social flows", () => {
  test.skip(!enabled, "Set AUTH_TEST_LOGIN=true and TEST_LOGIN_SECRET, then seed the database.");

  test("test login, post, follow, like, comment, and group chat", async ({ page }) => {
    await page.goto("/auth/signin");
    await page.getByPlaceholder("alice@postrr.dev").fill("alice@postrr.dev");
    await page.locator('input[type="password"]').fill(secret!);
    await page.getByRole("button", { name: /test user/i }).click();
    await page.waitForURL(/^(?!.*signin).*$/);

    await page.goto("/compose");
    await page.getByPlaceholder(/write the story/i).fill("Playwright post from Alice");
    await page.getByRole("button", { name: /publish/i }).click();
    await page.waitForURL(/\/p\//);
    await expect(page.getByText("Playwright post from Alice")).toBeVisible();

    await page.goto("/u/bob");
    const follow = page.getByRole("button", { name: /follow/i });
    if (await follow.count()) await follow.first().click();

    await page.goto("/");
    const like = page.locator("article").first().getByRole("button").first();
    await like.click();
    await page.locator("article").first().getByPlaceholder("Write a comment...").fill("Nice work");
    await page.locator("article").first().getByRole("button", { name: "Post" }).click();

    await page.goto("/messages");
    await page.getByPlaceholder("Group title").fill("E2E group");
    await page.getByPlaceholder("Add members by search").fill("bob");
    await page.getByRole("button", { name: /new group/i }).click();
    await page.getByPlaceholder("Message").fill("hello from playwright");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("hello from playwright")).toBeVisible();
  });
});
