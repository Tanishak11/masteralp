import { test, expect } from "@playwright/test";

test.describe("Navigation and page rendering", () => {
  test("homepage hero section is visible", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.locator("text=Adaptive learning")
    ).toBeVisible();
    await expect(
      page.locator("text=Get started")
    ).toBeVisible();
  });

  test("unauthenticated user is redirected from professor dashboard", async ({ page }) => {
    await page.goto("/professor/overview");
    // Should redirect to login or show auth page
    await page.waitForURL(/\/(login|register|api\/auth)/, { timeout: 10_000 });
  });

  test("unauthenticated user is redirected from student dashboard", async ({ page }) => {
    await page.goto("/student/dashboard");
    await page.waitForURL(/\/(login|register|api\/auth)/, { timeout: 10_000 });
  });

  test("404 page renders for unknown routes", async ({ page }) => {
    const res = await page.goto("/this-route-does-not-exist-xyz");
    expect(res?.status()).toBe(404);
  });

  test("health endpoint returns OK", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.status).toBe("ok");
  });
});
