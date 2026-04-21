import { test, expect } from "@playwright/test";

test.describe("Authentication flows", () => {
  test("landing page loads with sign-in and get-started links", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("text=MasterAlp")).toBeVisible();
    await expect(page.locator('a[href="/login"]')).toBeVisible();
    await expect(page.locator('a[href="/register"]')).toBeVisible();
  });

  test("login page renders form fields", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("text=Welcome back")).toBeVisible();
    await expect(page.locator('input[id="email"]')).toBeVisible();
    await expect(page.locator('input[id="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test("login shows error on invalid credentials", async ({ page }) => {
    await page.goto("/login");
    await page.fill('input[id="email"]', "bad@test.com");
    await page.fill('input[id="password"]', "wrongpassword");
    await page.click('button[type="submit"]');
    await expect(page.locator("text=Invalid email or password")).toBeVisible({ timeout: 10_000 });
  });

  test("register page renders form fields and role selector", async ({ page }) => {
    await page.goto("/register");
    await expect(page.locator("text=Create your account")).toBeVisible();
    await expect(page.locator('input[id="name"]')).toBeVisible();
    await expect(page.locator('input[id="email"]')).toBeVisible();
    await expect(page.locator('input[id="password"]')).toBeVisible();
    await expect(page.locator("text=Professor")).toBeVisible();
    await expect(page.locator("text=Student")).toBeVisible();
  });

  test("register page validates minimum password length", async ({ page }) => {
    await page.goto("/register");
    await page.fill('input[id="name"]', "Test User");
    await page.fill('input[id="email"]', "test@test.edu");
    await page.fill('input[id="password"]', "abc");
    await page.click('button[type="submit"]');
    // HTML5 validation prevents submission; form should still be visible
    await expect(page.locator("text=Create your account")).toBeVisible();
  });

  test("login page links to register and forgot-password", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator('a[href="/register"]')).toBeVisible();
    await expect(page.locator('a[href="/forgot-password"]')).toBeVisible();
  });

  test("register page links back to login", async ({ page }) => {
    await page.goto("/register");
    await expect(page.locator('a[href="/login"]')).toBeVisible();
  });
});
