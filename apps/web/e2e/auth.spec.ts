import { expect, test } from "@playwright/test";
import { emailOf, passwordOf, ROLES, signIn } from "./helpers";

test.describe("sign in and out", () => {
  test("the sign-in page explains that accounts come from the administrator", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByText("Accounts are created by the administrator")).toBeVisible();
    await expect(page.getByRole("link", { name: "Forgot your password?" })).toBeVisible();
  });

  test("pages that need a login send a visitor to the sign-in page", async ({ page }) => {
    for (const path of ["/", "/documents", "/production", "/admin/users", "/profile"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test("a wrong password is refused with a clear message and no session", async ({ page }) => {
    await signIn(page, "author", "not-the-password");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator(".alert.error")).toBeVisible();
    await page.goto("/documents");
    await expect(page).toHaveURL(/\/login/);
  });

  test("an unknown e-mail is refused the same way", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill("nobody@qms-demo.example");
    await page.getByLabel("Password").fill("whatever-password");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.locator(".alert.error")).toBeVisible();
  });

  for (const role of ROLES) {
    test(`${role} signs in, sees their name on the dashboard, and signs out`, async ({ page }) => {
      await signIn(page, role);
      await expect(page).toHaveURL("/");
      await expect(page.getByRole("heading", { name: /Good to see you/ })).toBeVisible();
      await expect(page.locator(".sidebar-footer .who-mail")).toContainText(emailOf(role));
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/login/);
      await page.goto("/documents");
      await expect(page).toHaveURL(/\/login/);
    });
  }

  test("forgot-password gives the same answer for a real and an unknown address (no account probing)", async ({ page }) => {
    const answer = async (email: string) => {
      await page.goto("/forgot-password");
      await page.getByLabel("E-mail").fill(email);
      await page.getByRole("button").first().click();
      await page.waitForLoadState("load");
      return (await page.locator(".content, .auth-card").first().innerText()).replace(/\s+/g, " ");
    };
    const known = await answer(emailOf("author"));
    const unknown = await answer("nobody@qms-demo.example");
    expect(known).toBe(unknown);
    expect(passwordOf("author")).toBeTruthy();
  });

  test("the sidebar menu scrolls and keeps the account block visible in a short window", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 });
    await signIn(page, "controller");
    const nav = page.locator(".nav");
    expect(await nav.evaluate((n) => n.scrollHeight > n.clientHeight)).toBe(true);
    await nav.evaluate((n) => (n.scrollTop = n.scrollHeight));
    await expect(page.getByRole("link", { name: /QMS scope/ })).toBeInViewport();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeInViewport();
  });
});
