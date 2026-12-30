import { expect, test } from "@playwright/test";

test("renders NEXUS Phase A1 foundation page without horizontal overflow", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Your Life\. Connected\. Intelligent\./i }),
  ).toBeVisible();
  await expect(page.getByText(/Live environment readiness/i)).toBeVisible();
  await expect(page.getByText(/Release A delivery progress/i)).toBeVisible();

  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasOverflow).toBe(false);
});

test("responds with structured JSON envelope on /api/health", async ({ request }) => {
  const response = await request.get("/api/health");
  expect([200, 503]).toContain(response.status());
  const json = await response.json();
  expect(json.meta.requestId).toBeTruthy();
  expect(json.data.service).toBe("nexus-web");
  expect(json.data.checks.database.status).toMatch(/healthy|unconfigured|unreachable/);
});
