import { expect, test, type Browser, type Page } from "@playwright/test";
import { ROLES, session, type Role } from "./helpers";

/**
 * Who can do what, as the screens show it. Every module page opens for every signed-in role (read access), and the
 * action buttons at the top appear only for roles holding the permission. The admin pages are for administrators.
 * If a role is meant to gain or lose an action, change this table on purpose: that is the review.
 */
const BUTTONS: Record<string, Partial<Record<Role, string[]>>> = {
  "/": { admin: ["+ New document"], author: ["+ New document"], checker: ["+ New document"], approver: ["+ New document"], reviewer: ["+ New document"], trainer: ["+ New document"], controller: ["+ New document"] },
  "/changes": { author: ["+ Raise a change"] },
  "/quality": Object.fromEntries(ROLES.map((r) => [r, ["Internal audits", "+ Raise NCR"]])),
  "/quality/audits": { approver: ["+ Plan audit"] },
  "/complaints": { author: ["+ Log complaint"] },
  "/notices": { checker: ["+ Raise notice"] },
  "/suppliers": { author: ["+ Register supplier"] },
  "/equipment": { reviewer: ["+ Register equipment"] },
  "/validation": { reviewer: ["+ Register"] },
  "/production": { author: ["+ Open batch"] },
  "/design": { author: ["+ New project"] },
  "/objectives": { controller: ["+ New objective"] },
  "/communications": { admin: ["+ New entry"], controller: ["+ New entry"] },
  "/reviews": { controller: ["+ Plan review"] },
};

const HEADINGS: Record<string, string> = {
  "/documents": "Documents", "/documents/external": "External documents", "/training": "Training", "/changes": "Change control",
  "/quality": "Nonconformance & CAPA", "/quality/audits": "Internal audits", "/complaints": "Complaints & regulatory reporting", "/notices": "Advisory notices & recall",
  "/suppliers": "Suppliers", "/equipment": "Equipment & calibration", "/environment": "Work environment", "/validation": "Validation",
  "/production": "Production & traceability", "/design": "Design & development", "/objectives": "Quality objectives", "/policy": "Quality policy",
  "/organisation": "Organisation & responsibilities", "/communications": "Internal communication", "/reviews": "Management review", "/notifications": "Notifications", "/profile": "My profile",
};

const ADMIN_PAGES: Record<string, { heading: string; roles: Role[] }> = {
  "/admin/users": { heading: "Users", roles: ["admin"] },
  "/admin/document-access": { heading: "Document access", roles: ["controller"] },
  "/admin/retention": { heading: "Retention", roles: ["controller"] },
  "/admin/import": { heading: "Import existing documents", roles: ["controller"] },
  "/admin/scope": { heading: "QMS scope", roles: ["controller"] },
};

const actionButtons = (page: Page) => page.locator(".content a.btn").allInnerTexts().then((t) => t.map((x) => x.trim()));

const pages = new Map<Role, Page>();
test.beforeAll(async ({ browser }: { browser: Browser }) => {
  for (const role of ROLES) pages.set(role, (await session(browser, role)).page);
});
test.afterAll(async () => {
  for (const page of pages.values()) await page.context().close();
});

test.describe("menu", () => {
  for (const role of ROLES) {
    test(`${role} sees the module menu${role === "admin" ? " and Users" : role === "controller" ? " and the document-administration pages" : " and no administration links"}`, async () => {
      const page = pages.get(role) as Page;
      await page.goto("/");
      const links = (await page.locator(".nav a").allInnerTexts()).map((t) => t.replace(/^\S+\s/, "").trim());
      expect(links.slice(0, 19)).toEqual(["Dashboard", "Documents", "Training", "Changes", "NCR & CAPA", "Internal audits", "Complaints", "Notices & recall", "Suppliers", "Equipment", "Environment", "Validation", "Production", "Design", "Objectives", "Quality policy", "Organisation", "Communication", "Management review"]);
      const admin = role === "admin" ? ["Users"] : role === "controller" ? ["Document access", "Retention", "Import", "QMS scope"] : [];
      expect(links.slice(19)).toEqual(admin);
      await expect(page.locator(".sidebar-footer .avatar")).toBeVisible();
    });
  }
});

test.describe("every role can open every module page", () => {
  for (const [path, heading] of Object.entries(HEADINGS)) {
    test(`${path} opens for all seven roles`, async () => {
      for (const role of ROLES) {
        const page = pages.get(role) as Page;
        const response = await page.goto(path);
        expect(response?.status(), `${role} ${path}`).toBe(200);
        await expect(page.locator(".content h1").first(), `${role} ${path}`).toContainText(heading);
      }
    });
  }
});

test.describe("action buttons follow permissions", () => {
  for (const [path, byRole] of Object.entries(BUTTONS)) {
    test(`${path}: ${Object.entries(byRole).filter(([, b]) => b?.length).map(([r]) => r).join(", ") || "nobody"} get the action buttons`, async () => {
      for (const role of ROLES) {
        const page = pages.get(role) as Page;
        await page.goto(path);
        expect(await actionButtons(page), `${role} on ${path}`).toEqual(byRole[role] ?? []);
      }
    });
  }
});

test.describe("administration pages", () => {
  for (const [path, rule] of Object.entries(ADMIN_PAGES)) {
    test(`${path} opens only for ${rule.roles.join(" and ")}; everyone else lands on the dashboard with an explanation`, async () => {
      for (const role of ROLES) {
        const page = pages.get(role) as Page;
        await page.goto(path);
        if (rule.roles.includes(role)) await expect(page.locator(".content h1").first(), `${role} ${path}`).toContainText(rule.heading);
        else {
          await expect(page, `${role} ${path}`).toHaveURL(/^http:\/\/[^/]+\/(\?error=.*)?$/);
          await expect(page.getByRole("heading", { name: /Good to see you/ })).toBeVisible();
          await expect(page.locator(".content .alert.error"), `${role} ${path}: the refusal is explained`).toContainText(/administrator|permission|not allowed|only/i);
        }
      }
    });
  }
});
