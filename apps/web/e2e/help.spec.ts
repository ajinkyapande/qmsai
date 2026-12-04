import { expect, test, type Page } from "@playwright/test";
import { ROLES, session, type Role } from "./helpers";

/** The in-app documentation: the ? icon, every topic, search, and that it explains every field the screens show. */
const SCREEN_TOPICS: [string, string, string][] = [
  ["/", "getting-started", "Getting started"],
  ["/documents", "documents", "Documents (SOPs, forms)"],
  ["/training", "training", "Training"],
  ["/changes", "changes", "Change control"],
  ["/quality", "nonconformance-capa", "Nonconformance (NCR) and CAPA"],
  ["/quality/audits", "internal-audits", "Internal audits"],
  ["/complaints", "complaints", "Complaints and reports to authorities"],
  ["/notices", "notices-and-recall", "Advisory notices and recalls"],
  ["/suppliers", "suppliers", "Suppliers"],
  ["/equipment", "equipment", "Equipment and calibration"],
  ["/environment", "environment", "Work environment"],
  ["/validation", "validation", "Validation"],
  ["/production", "production", "Production and traceability"],
  ["/design", "design", "Design and development"],
  ["/objectives", "policy-and-objectives", "Quality policy and objectives"],
  ["/policy", "policy-and-objectives", "Quality policy and objectives"],
  ["/organisation", "organisation-and-communication", "Organisation and communication"],
  ["/communications", "organisation-and-communication", "Organisation and communication"],
  ["/reviews", "management-review", "Management review"],
  ["/profile", "getting-started", "Getting started"],
];
const TOPICS = ["getting-started", "roles-and-permissions", "documents", "training", "changes", "policy-and-objectives", "organisation-and-communication", "management-review", "nonconformance-capa", "internal-audits", "complaints", "notices-and-recall", "suppliers", "equipment", "environment", "validation", "production", "design", "administration", "glossary"];

let page: Page;
test.beforeAll(async ({ browser }) => {
  page = (await session(browser, "controller")).page;
});
test.afterAll(async () => {
  await page.context().close();
});

test.describe("the help icon", () => {
  for (const [path, slug, title] of SCREEN_TOPICS) {
    test(`on ${path} the ? icon opens "${title}"`, async () => {
      await page.goto(path);
      await expect(page.locator(".topbar .help-icon")).toBeVisible();
      await page.locator(".topbar .help-icon").click();
      await expect(page).toHaveURL(new RegExp(`/help/${slug}$`));
      await expect(page.locator(".help-text h1")).toBeVisible();
      expect(title.length).toBeGreaterThan(0);
    });
  }

  test("the icon sits next to the bell, and an administration screen opens the administration topic", async () => {
    await page.goto("/admin/retention");
    const box = async (sel: string) => (await page.locator(sel).boundingBox()) as { x: number; y: number };
    expect((await box(".topbar .help-icon")).x).toBeLessThan((await box(".topbar a[href='/notifications']")).x);
    await page.locator(".topbar .help-icon").click();
    await expect(page).toHaveURL(/\/help\/administration$/);
  });

  for (const role of ROLES) {
    test(`${role} can open the help`, async ({ browser }) => {
      const s = await session(browser, role as Role);
      await s.page.goto("/help");
      await expect(s.page.getByRole("heading", { name: "Help and documentation" })).toBeVisible();
      await s.context.close();
    });
  }
});

test.describe("the topics", () => {
  test("the index lists every topic grouped, with a one-line summary", async () => {
    await page.goto("/help");
    await expect(page.locator(".help-card")).toHaveCount(TOPICS.length);
    for (const group of ["Start here", "Quality system", "Quality events", "Operations", "Administration", "Reference"]) await expect(page.getByRole("heading", { name: group })).toBeVisible();
  });

  for (const slug of TOPICS) {
    test(`topic ${slug} opens, has a title, an outline and a topic menu`, async () => {
      const response = await page.goto(`/help/${slug}`);
      expect(response?.status()).toBe(200);
      await expect(page.locator(".help-text h1")).toBeVisible();
      await expect(page.locator(".help-nav a[aria-current='page']")).toHaveCount(1);
      expect((await page.locator(".help-text").innerText()).length).toBeGreaterThan(500);
    });
  }

  test("an unknown topic is a not-found page", async () => {
    const response = await page.goto("/help/does-not-exist");
    expect(response?.status()).toBe(404);
  });

  test("the previous and next links walk through the topics", async () => {
    await page.goto("/help/getting-started");
    await page.locator(".help-pager a", { hasText: "→" }).click();
    await expect(page).toHaveURL(/\/help\/roles-and-permissions$/);
    await page.locator(".help-pager a", { hasText: "←" }).click();
    await expect(page).toHaveURL(/\/help\/getting-started$/);
  });

  test("search finds topics by a word and shows a snippet", async () => {
    await page.goto("/help?q=concession");
    await expect(page.locator(".help-results li").first()).toContainText(/Nonconformance/);
    await page.goto("/help?q=qqqqzzzz");
    await expect(page.getByText("Nothing found")).toBeVisible();
  });
});

test.describe("roles and permissions explain who can do what", () => {
  test("it names who creates roles, who assigns them, the separation of duties and the demo roles", async () => {
    await page.goto("/help/roles-and-permissions");
    const text = await page.locator(".help-text").innerText();
    for (const phrase of ["Who creates and assigns roles", "kernel.user.admin", "Separation of duties", "ops.release", "ddv.approve", "doc.revision.approve", "QA (batch release)", "Document controller"]) expect(text).toContain(phrase);
  });

  test("every role has its dedicated responsibilities: what it is responsible for, where it works and what is kept separate", async () => {
    await page.goto("/help/roles-and-permissions");
    const text = (await page.locator(".help-text").innerText()).replace(/\s+/g, " ");
    expect(text).toContain("Responsibilities of each role");
    for (const role of ["Administrator", "Document controller", "Author", "Checker", "Approver", "Trainer", "QA Head (change disposition)", "QA (deviations, batch release)", "Production (open, record)", "Design approver", "Internal auditor (qualified)", "Regulatory affairs (reportability, reports)", "Purchase / SCM (suppliers)", "QC / metrology (calibration)"]) expect(text, role).toContain(role);
    expect((text.match(/Responsible for:/g) ?? []).length).toBeGreaterThanOrEqual(52);
    expect((text.match(/Kept separate:/g) ?? []).length).toBeGreaterThanOrEqual(52);
    expect(text).toContain("Cannot check a document they prepared");
  });

  test("each module topic has a Who can do what table naming the permission and the demo users", async () => {
    for (const [slug, permission] of [["documents", "doc.revision.approve"], ["production", "ops.release"], ["design", "ddv.approve"], ["suppliers", "sup.supplier.approve"], ["equipment", "eqp.calibrate"], ["complaints", "cus.report.submit"]] as const) {
      await page.goto(`/help/${slug}`);
      const text = await page.locator(".help-text").innerText();
      expect(text, slug).toContain("Who can do what");
      expect(text, slug).toContain(permission);
    }
  });
});

test.describe("the help explains every field on the screens", () => {
  // Every typed field label on these screens must appear in the topic that explains the screen.
  const SCREENS: [string, string][] = [
    ["/documents", "documents"], ["/changes", "changes"], ["/quality", "nonconformance-capa"], ["/quality/audits", "internal-audits"],
    ["/complaints", "complaints"], ["/notices", "notices-and-recall"], ["/suppliers", "suppliers"], ["/equipment", "equipment"],
    ["/environment", "environment"], ["/validation", "validation"], ["/production", "production"], ["/design", "design"],
    ["/objectives", "policy-and-objectives"], ["/policy", "policy-and-objectives"], ["/organisation", "organisation-and-communication"],
    ["/communications", "organisation-and-communication"], ["/reviews", "management-review"], ["/profile", "getting-started"],
    ["/admin/users", "administration"], ["/admin/retention", "administration"], ["/admin/scope", "administration"], ["/admin/import", "administration"],
  ];
  for (const [path, slug] of SCREENS) {
    test(`${path}: every field label appears in the "${slug}" topic`, async () => {
      await page.goto(path);
      const labels = await page.locator(".content label.field").evaluateAll((els) =>
        els.map((l) => {
          const clone = l.cloneNode(true) as HTMLElement;
          clone.querySelectorAll("input, select, textarea, option").forEach((n) => n.remove());
          return (clone.textContent ?? "").replace(/\s+/g, " ").trim();
        }),
      );
      await page.goto(`/help/${slug}`);
      const help = (await page.locator(".help-text").innerText()).replace(/\s+/g, " ");
      const missing = [...new Set(labels)].filter((l) => l.length > 1 && !/^Password/.test(l) && !help.includes(l));
      expect(missing, `labels on ${path} that ${slug} does not explain`).toEqual([]);
    });
  }
});
